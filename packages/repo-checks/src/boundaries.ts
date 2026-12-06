// Derives the one allowed rev-dep config from the workspace, and reports every way the
// repo deviates from it. Pure: all inputs are passed in, so it is tested without a filesystem.
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";

/** A project directory relative to the repo root, e.g. `apps/web`. */
export const ProjectDirSchema = z
  .string()
  .regex(/^(?:apps|packages)\/[^/]+$/u)
  .brand<"ProjectDir">();
export type ProjectDir = z.infer<typeof ProjectDirSchema>;

/** A file path relative to the repo root, with `/` separators. */
export const RepoFileSchema = z.string().min(1).brand<"RepoFile">();
export type RepoFile = z.infer<typeof RepoFileSchema>;

export const PackageNameSchema = z.string().min(1).brand<"PackageName">();
export type PackageName = z.infer<typeof PackageNameSchema>;

const DependencyMapSchema = z.record(z.string(), z.string()).default({});

export const PackageJsonSchema = z.object({
  name: PackageNameSchema,
  dependencies: DependencyMapSchema,
  devDependencies: DependencyMapSchema,
  peerDependencies: DependencyMapSchema,
  // Source-only packages expose plain paths; conditional exports are not supported.
  exports: z.union([z.string(), z.record(z.string(), z.string())]).optional(),
});
export type PackageJson = z.infer<typeof PackageJsonSchema>;

export type ProjectInput = {
  readonly dir: ProjectDir;
  /** `null` when the directory has no package.json. */
  readonly manifest: PackageJson | null;
};

const ProblemSchema = z.string().min(1).brand<"Problem">();
export type Problem = z.infer<typeof ProblemSchema>;
const problem = (message: string) => ProblemSchema.parse(message);

/** Files rev-dep analyses. Every one of them must belong to a project. */
const SOURCE_FILE = /\.(?:[cm]?[jt]s|[jt]sx)$/u;

const SOURCE_FILES_EXCLUDED = ["**/node_modules/**", "**/dist/**"];

const workspaceDependencies = (manifest: PackageJson) =>
  [
    ...Object.entries(manifest.dependencies),
    ...Object.entries(manifest.devDependencies),
    ...Object.entries(manifest.peerDependencies),
  ]
    .filter(([, version]) => version.startsWith("workspace:"))
    .map(([name]) => PackageNameSchema.parse(name));

const exportTargets = (manifest: PackageJson) => {
  if (manifest.exports === undefined) {
    return [];
  }
  return typeof manifest.exports === "string"
    ? [manifest.exports]
    : Object.values(manifest.exports);
};

const expectedWorkspace = (dir: ProjectDir, allow: readonly string[]) => ({
  path: dir,
  followMonorepoPackages: false,
  moduleBoundaries: [
    {
      name: `${dir} imports only itself and the exports of its workspace dependencies`,
      pattern: "**/*",
      allow: ["**/*", ...allow],
    },
  ],
  circularImportsDetection: {},
  unresolvedImportsDetection: {},
  missingNodeModulesDetection: {},
  devDepsUsageOnProdDetection: {},
});

/**
 * The only rev-dep config the repo may have: one workspace per project, each allowed to
 * import its own files plus the `exports` entry files of the workspace packages it declares.
 */
export const deriveRevDepConfig = (projects: readonly ProjectInput[]) => {
  const problems: Problem[] = [];
  const byName = new Map(
    projects.flatMap((project) =>
      project.manifest === null ? [] : [[project.manifest.name, project.dir] as const],
    ),
  );
  const manifests = new Map(projects.map((project) => [project.dir, project.manifest]));

  const workspaces = projects
    .toSorted((a, b) => a.dir.localeCompare(b.dir))
    .flatMap((project) => {
      if (project.manifest === null) {
        problems.push(problem(`${project.dir} has no package.json.`));
        return [];
      }
      const allow = workspaceDependencies(project.manifest).flatMap((dependency) => {
        const dependencyDir = byName.get(dependency);
        if (dependencyDir === undefined) {
          problems.push(
            problem(`${project.dir} depends on ${dependency}, which is not a workspace project.`),
          );
          return [];
        }
        if (dependencyDir.startsWith("apps/")) {
          problems.push(
            problem(
              `${project.dir} depends on the app ${dependencyDir}. Apps cannot be dependencies; move shared code into a package.`,
            ),
          );
          return [];
        }
        const dependencyManifest = manifests.get(dependencyDir) ?? null;
        const targets = dependencyManifest === null ? [] : exportTargets(dependencyManifest);
        if (targets.length === 0) {
          problems.push(
            problem(
              `${project.dir} depends on ${dependencyDir}, which has no "exports" in its package.json.`,
            ),
          );
        }
        return targets.map((target) =>
          path.posix.relative(project.dir, path.posix.join(dependencyDir, target)),
        );
      });
      return [expectedWorkspace(project.dir, allow.toSorted())];
    });

  return {
    config: {
      configVersion: "2.2",
      failOnEmptyWorkspace: true,
      workspaces,
    },
    problems,
  };
};

export type RevDepConfig = ReturnType<typeof deriveRevDepConfig>["config"];

export type CheckInput = {
  readonly projects: readonly ProjectInput[];
  /** The parsed `rev-dep.config.json`, or `null` when it is missing. */
  readonly actualConfig: unknown;
  /** Every tracked or untracked-but-not-ignored file in the repo. */
  readonly files: readonly RepoFile[];
};

const WorkspacePathsSchema = z.object({
  workspaces: z.array(z.object({ path: z.string() })),
});

export const checkBoundaries = ({ projects, actualConfig, files }: CheckInput) => {
  const { config, problems } = deriveRevDepConfig(projects);

  const uncovered = files.filter(
    (file) =>
      SOURCE_FILE.test(file) &&
      !SOURCE_FILES_EXCLUDED.some((pattern) => path.posix.matchesGlob(file, pattern)) &&
      !projects.some((project) => file.startsWith(`${project.dir}/`)),
  );
  for (const file of uncovered) {
    problems.push(
      problem(
        `${file} is not inside a project, so no import rule covers it. Move it into apps/<name> or packages/<name>.`,
      ),
    );
  }

  if (!isDeepStrictEqual(actualConfig, config)) {
    const actualPaths = new Set(
      WorkspacePathsSchema.safeParse(actualConfig).data?.workspaces.map(
        (workspace) => workspace.path,
      ) ?? [],
    );
    const expectedPaths = new Set(config.workspaces.map((workspace) => workspace.path));
    for (const missing of expectedPaths.difference(actualPaths)) {
      problems.push(problem(`rev-dep.config.json has no workspace for the project ${missing}.`));
    }
    for (const stale of actualPaths.difference(expectedPaths)) {
      problems.push(
        problem(`rev-dep.config.json has a workspace for ${stale}, which is not a project.`),
      );
    }
    problems.push(
      problem(
        "rev-dep.config.json does not match the rules derived from the workspace. Run `moon run repo-checks:boundaries-write` to regenerate it, and review the diff.",
      ),
    );
  }

  return { config, problems };
};
