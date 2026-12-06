// Derives the one allowed rev-dep config from the workspace, and reports every way the
// repo deviates from it. Pure: all inputs are passed in, so it is tested without a filesystem.
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { Data, Effect, Option, Schema } from "effect";

/** A project directory relative to the repo root, e.g. `apps/web`. */
export const ProjectDir = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^(?:apps|packages)\/[^/]+$/u)),
  Schema.brand("ProjectDir"),
);
export type ProjectDir = typeof ProjectDir.Type;

/** A file path relative to the repo root, with `/` separators. */
export const RepoFile = Schema.NonEmptyString.pipe(Schema.brand("RepoFile"));
export type RepoFile = typeof RepoFile.Type;

export const PackageName = Schema.NonEmptyString.pipe(Schema.brand("PackageName"));
export type PackageName = typeof PackageName.Type;

const DependencyMap = Schema.Record(Schema.String, Schema.String).pipe(
  Schema.withDecodingDefaultKey(Effect.succeed({})),
);

export const PackageJson = Schema.Struct({
  name: PackageName,
  dependencies: DependencyMap,
  devDependencies: DependencyMap,
  peerDependencies: DependencyMap,
  // Source-only packages expose plain paths; conditional exports are not supported.
  exports: Schema.optionalKey(
    Schema.Union([Schema.String, Schema.Record(Schema.String, Schema.String)]),
  ),
});
export type PackageJson = typeof PackageJson.Type;

export type Project = {
  readonly dir: ProjectDir;
  /** `null` when the directory has no package.json. */
  readonly manifest: PackageJson | null;
};

export type Problem = Data.TaggedEnum<{
  MissingManifest: { readonly dir: ProjectDir };
  UnknownDependency: { readonly dir: ProjectDir; readonly dependency: PackageName };
  AppDependency: { readonly dir: ProjectDir; readonly app: ProjectDir };
  DependencyWithoutExports: { readonly dir: ProjectDir; readonly dependency: ProjectDir };
  UncoveredFile: { readonly file: RepoFile };
  MissingWorkspace: { readonly dir: ProjectDir };
  StaleWorkspace: { readonly path: string };
  // oxlint-disable-next-line typescript/ban-types -- a variant without fields
  ConfigDrift: {};
}>;
export const Problem = Data.taggedEnum<Problem>();

/** Problems that regenerating `rev-dep.config.json` fixes. */
export const isFixedByRegenerating = (problem: Problem) =>
  Problem.$is("MissingWorkspace")(problem) ||
  Problem.$is("StaleWorkspace")(problem) ||
  Problem.$is("ConfigDrift")(problem);

export const formatProblem = Problem.$match({
  MissingManifest: ({ dir }) => `${dir} has no package.json.`,
  UnknownDependency: ({ dir, dependency }) =>
    `${dir} depends on ${dependency}, which is not a workspace project.`,
  AppDependency: ({ dir, app }) =>
    `${dir} depends on the app ${app}. Apps cannot be dependencies; move shared code into a package.`,
  DependencyWithoutExports: ({ dir, dependency }) =>
    `${dir} depends on ${dependency}, which has no "exports" in its package.json.`,
  UncoveredFile: ({ file }) =>
    `${file} is not inside a project, so no import rule covers it. Move it into apps/<name> or packages/<name>.`,
  MissingWorkspace: ({ dir }) => `rev-dep.config.json has no workspace for the project ${dir}.`,
  StaleWorkspace: ({ path: stalePath }) =>
    `rev-dep.config.json has a workspace for ${stalePath}, which is not a project.`,
  ConfigDrift: () =>
    "rev-dep.config.json does not match the rules derived from the workspace. Run `moon run repo-checks:boundaries-write` to regenerate it, and review the diff.",
});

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
    .map(([name]) => PackageName.make(name));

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
export const deriveRevDepConfig = (projects: readonly Project[]) => {
  const problems: Problem[] = [];
  const dirByName = new Map(
    projects.flatMap((project) =>
      project.manifest === null ? [] : [[project.manifest.name, project.dir] as const],
    ),
  );
  const manifestByDir = new Map(projects.map((project) => [project.dir, project.manifest]));

  const allowedImports = (dir: ProjectDir, manifest: PackageJson) =>
    workspaceDependencies(manifest).flatMap((dependency) => {
      const dependencyDir = dirByName.get(dependency);
      if (dependencyDir === undefined) {
        problems.push(Problem.UnknownDependency({ dir, dependency }));
        return [];
      }
      if (dependencyDir.startsWith("apps/")) {
        problems.push(Problem.AppDependency({ dir, app: dependencyDir }));
        return [];
      }
      const dependencyManifest = manifestByDir.get(dependencyDir) ?? null;
      const targets = dependencyManifest === null ? [] : exportTargets(dependencyManifest);
      if (targets.length === 0) {
        problems.push(Problem.DependencyWithoutExports({ dir, dependency: dependencyDir }));
      }
      return targets.map((target) =>
        path.posix.relative(dir, path.posix.join(dependencyDir, target)),
      );
    });

  const workspaces = projects
    .toSorted((a, b) => a.dir.localeCompare(b.dir))
    .flatMap(({ dir, manifest }) => {
      if (manifest === null) {
        problems.push(Problem.MissingManifest({ dir }));
        return [];
      }
      return [expectedWorkspace(dir, allowedImports(dir, manifest).toSorted())];
    });

  return {
    config: { configVersion: "2.2", failOnEmptyWorkspace: true, workspaces },
    problems,
  };
};

export type RevDepConfig = ReturnType<typeof deriveRevDepConfig>["config"];

const decodeWorkspacePaths = Schema.decodeUnknownOption(
  Schema.Struct({ workspaces: Schema.Array(Schema.Struct({ path: Schema.String })) }),
);

const uncoveredFiles = (projects: readonly Project[], files: readonly RepoFile[]) =>
  files.filter(
    (file) =>
      SOURCE_FILE.test(file) &&
      !SOURCE_FILES_EXCLUDED.some((pattern) => path.posix.matchesGlob(file, pattern)) &&
      !projects.some((project) => file.startsWith(`${project.dir}/`)),
  );

const configProblems = (expected: RevDepConfig, actual: unknown): Problem[] => {
  if (isDeepStrictEqual(actual, expected)) {
    return [];
  }
  const actualPaths = new Set(
    decodeWorkspacePaths(actual).pipe(
      Option.map(({ workspaces }) => workspaces.map((workspace) => workspace.path)),
      Option.getOrElse(() => []),
    ),
  );
  const expectedPaths = new Set<string>(expected.workspaces.map((workspace) => workspace.path));
  return [
    ...expected.workspaces
      .filter((workspace) => !actualPaths.has(workspace.path))
      .map((workspace) => Problem.MissingWorkspace({ dir: workspace.path })),
    ...[...actualPaths.difference(expectedPaths)].map((stalePath) =>
      Problem.StaleWorkspace({ path: stalePath }),
    ),
    Problem.ConfigDrift(),
  ];
};

export type CheckInput = {
  readonly projects: readonly Project[];
  /** The parsed `rev-dep.config.json`, or `null` when it is missing. */
  readonly actualConfig: unknown;
  /** Every tracked or untracked-but-not-ignored file in the repo. */
  readonly files: readonly RepoFile[];
};

export const checkBoundaries = ({ projects, actualConfig, files }: CheckInput) => {
  const { config, problems } = deriveRevDepConfig(projects);
  return {
    config,
    problems: [
      ...problems,
      ...uncoveredFiles(projects, files).map((file) => Problem.UncoveredFile({ file })),
      ...configProblems(config, actualConfig),
    ],
  };
};
