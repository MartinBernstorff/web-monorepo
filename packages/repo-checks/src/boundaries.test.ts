import { describe, expect, it } from "vitest";
import {
  checkBoundaries,
  deriveRevDepConfig,
  PackageJsonSchema,
  ProjectDirSchema,
  RepoFileSchema,
} from "./boundaries.ts";

const project = (dir: string, manifest: Record<string, unknown> | null) => ({
  dir: ProjectDirSchema.parse(dir),
  manifest: manifest === null ? null : PackageJsonSchema.parse(manifest),
});

const uiLib = project("packages/ui-lib", {
  name: "@repo/ui-lib",
  exports: { ".": "./src/index.ts", "./styles.css": "./src/styles.css" },
});
const web = project("apps/web", {
  name: "@repo/web",
  dependencies: { "@repo/ui-lib": "workspace:*", react: "^19.0.0" },
});
const projects = [web, uiLib];
const files = (...paths: string[]) => paths.map((file) => RepoFileSchema.parse(file));

const validConfig = deriveRevDepConfig(projects).config;

describe("deriveRevDepConfig", () => {
  it("allows each project its own files plus the exports of its workspace dependencies", () => {
    const { config, problems } = deriveRevDepConfig(projects);

    expect(problems).toStrictEqual([]);
    expect(config.workspaces.map((workspace) => workspace.path)).toStrictEqual([
      "apps/web",
      "packages/ui-lib",
    ]);
    expect(config.workspaces[0]?.moduleBoundaries[0]?.allow).toStrictEqual([
      "**/*",
      "../../packages/ui-lib/src/index.ts",
      "../../packages/ui-lib/src/styles.css",
    ]);
    expect(config.workspaces[1]?.moduleBoundaries[0]?.allow).toStrictEqual(["**/*"]);
  });

  it("rejects depending on an app", () => {
    const other = project("apps/other", {
      name: "@repo/other",
      dependencies: { "@repo/web": "workspace:*" },
    });

    expect(deriveRevDepConfig([...projects, other]).problems).toStrictEqual([
      expect.stringContaining("apps/other depends on the app apps/web"),
    ]);
  });

  it("rejects depending on a package without exports", () => {
    const bare = project("packages/bare", { name: "@repo/bare" });
    const consumer = project("apps/consumer", {
      name: "@repo/consumer",
      devDependencies: { "@repo/bare": "workspace:^" },
    });

    expect(deriveRevDepConfig([bare, consumer]).problems).toStrictEqual([
      expect.stringContaining('packages/bare, which has no "exports"'),
    ]);
  });

  it("rejects workspace dependencies that are not projects, and projects without package.json", () => {
    const orphan = project("apps/orphan", null);
    const broken = project("apps/broken", {
      name: "@repo/broken",
      dependencies: { "@repo/missing": "workspace:*" },
    });

    expect(deriveRevDepConfig([orphan, broken]).problems).toStrictEqual([
      expect.stringContaining("@repo/missing, which is not a workspace project"),
      "apps/orphan has no package.json.",
    ]);
  });
});

describe("checkBoundaries", () => {
  it("passes when the config matches and every source file is in a project", () => {
    const result = checkBoundaries({
      projects,
      actualConfig: validConfig,
      files: files("apps/web/src/main.tsx", "packages/ui-lib/src/index.ts", "README.md"),
    });

    expect(result.problems).toStrictEqual([]);
  });

  it("fails when a project has no workspace in the config", () => {
    const newApp = project("apps/new", { name: "@repo/new" });

    const { problems } = checkBoundaries({
      projects: [...projects, newApp],
      actualConfig: validConfig,
      files: [],
    });

    expect(problems).toContain("rev-dep.config.json has no workspace for the project apps/new.");
  });

  it("fails when the config has a workspace for a project that no longer exists", () => {
    const { problems } = checkBoundaries({
      projects: [web],
      actualConfig: validConfig,
      files: [],
    });

    expect(problems).toContain(
      "rev-dep.config.json has a workspace for packages/ui-lib, which is not a project.",
    );
  });

  it("fails when a rule was loosened by hand", () => {
    const loosened = structuredClone(validConfig);
    loosened.workspaces[0]?.moduleBoundaries[0]?.allow.push("../../apps/**/*");

    const { problems } = checkBoundaries({ projects, actualConfig: loosened, files: [] });

    expect(problems).toStrictEqual([
      expect.stringContaining("does not match the rules derived from the workspace"),
    ]);
  });

  it("fails when the config file is missing", () => {
    const { problems } = checkBoundaries({ projects, actualConfig: null, files: [] });

    expect(problems).toContain("rev-dep.config.json has no workspace for the project apps/web.");
  });

  it("fails for source files outside every project, ignoring node_modules and non-source files", () => {
    const { problems } = checkBoundaries({
      projects,
      actualConfig: validConfig,
      files: files(
        "scripts/deploy.ts",
        "vite.config.mjs",
        "node_modules/x/index.js",
        "docs/README.md",
        "apps/web/src/app.tsx",
      ),
    });

    expect(problems).toStrictEqual([
      expect.stringMatching(/^scripts\/deploy\.ts is not inside a project/u),
      expect.stringMatching(/^vite\.config\.mjs is not inside a project/u),
    ]);
  });
});
