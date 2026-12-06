import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  checkBoundaries,
  deriveRevDepConfig,
  PackageJson,
  PackageName,
  Problem,
  ProjectDir,
  RepoFile,
} from "./boundaries.ts";

const decodePackageJson = Schema.decodeUnknownSync(PackageJson);

const project = (dir: string, manifest: Record<string, unknown> | null) => ({
  dir: ProjectDir.make(dir),
  manifest: manifest === null ? null : decodePackageJson(manifest),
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
const files = (...paths: string[]) => paths.map((file) => RepoFile.make(file));
const dir = (value: string) => ProjectDir.make(value);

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
      Problem.AppDependency({ dir: dir("apps/other"), app: dir("apps/web") }),
    ]);
  });

  it("rejects depending on a package without exports", () => {
    const bare = project("packages/bare", { name: "@repo/bare" });
    const consumer = project("apps/consumer", {
      name: "@repo/consumer",
      devDependencies: { "@repo/bare": "workspace:^" },
    });

    expect(deriveRevDepConfig([bare, consumer]).problems).toStrictEqual([
      Problem.DependencyWithoutExports({
        dir: dir("apps/consumer"),
        dependency: dir("packages/bare"),
      }),
    ]);
  });

  it("rejects workspace dependencies that are not projects, and projects without package.json", () => {
    const orphan = project("apps/orphan", null);
    const broken = project("apps/broken", {
      name: "@repo/broken",
      dependencies: { "@repo/missing": "workspace:*" },
    });

    expect(deriveRevDepConfig([orphan, broken]).problems).toStrictEqual([
      Problem.UnknownDependency({
        dir: dir("apps/broken"),
        dependency: PackageName.make("@repo/missing"),
      }),
      Problem.MissingManifest({ dir: dir("apps/orphan") }),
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

    expect(problems).toStrictEqual([
      Problem.MissingWorkspace({ dir: dir("apps/new") }),
      Problem.ConfigDrift(),
    ]);
  });

  it("fails when the config has a workspace for a project that no longer exists", () => {
    const { problems } = checkBoundaries({ projects: [web], actualConfig: validConfig, files: [] });

    expect(problems).toStrictEqual([
      Problem.UnknownDependency({
        dir: dir("apps/web"),
        dependency: PackageName.make("@repo/ui-lib"),
      }),
      Problem.StaleWorkspace({ path: "packages/ui-lib" }),
      Problem.ConfigDrift(),
    ]);
  });

  it("fails when a rule was loosened by hand", () => {
    const loosened = structuredClone(validConfig);
    loosened.workspaces[0]?.moduleBoundaries[0]?.allow.push("../../apps/**/*");

    const { problems } = checkBoundaries({ projects, actualConfig: loosened, files: [] });

    expect(problems).toStrictEqual([Problem.ConfigDrift()]);
  });

  it("fails when the config file is missing", () => {
    const { problems } = checkBoundaries({ projects, actualConfig: null, files: [] });

    expect(problems).toStrictEqual([
      Problem.MissingWorkspace({ dir: dir("apps/web") }),
      Problem.MissingWorkspace({ dir: dir("packages/ui-lib") }),
      Problem.ConfigDrift(),
    ]);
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
      Problem.UncoveredFile({ file: RepoFile.make("scripts/deploy.ts") }),
      Problem.UncoveredFile({ file: RepoFile.make("vite.config.mjs") }),
    ]);
  });
});
