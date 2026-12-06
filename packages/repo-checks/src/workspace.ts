import { Context, Effect, FileSystem, Layer, Path, PlatformError, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { PackageJson, ProjectDir, RepoFile } from "./boundaries.ts";
import type { Project, RevDepConfig } from "./boundaries.ts";

const CONFIG_FILE = "rev-dep.config.json";
const PROJECT_ROOTS = ["apps", "packages"];

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));
const decodePackageJson = Schema.decodeUnknownEffect(Schema.fromJsonString(PackageJson));

export type WorkspaceError = PlatformError.PlatformError | Schema.SchemaError;

export class Workspace extends Context.Service<
  Workspace,
  {
    readonly projects: Effect.Effect<readonly Project[], WorkspaceError>;
    readonly files: Effect.Effect<readonly RepoFile[], WorkspaceError>;
    readonly readConfig: Effect.Effect<unknown, WorkspaceError>;
    readonly writeConfig: (config: RevDepConfig) => Effect.Effect<void, WorkspaceError>;
  }
>()("repo-checks/Workspace") {
  static readonly layer = Layer.effect(
    Workspace,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const paths = yield* Path.Path;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

      const readProject = (dir: ProjectDir) =>
        Effect.gen(function* () {
          const manifestFile = paths.join(dir, "package.json");
          const manifest = (yield* fs.exists(manifestFile))
            ? yield* fs.readFileString(manifestFile).pipe(Effect.flatMap(decodePackageJson))
            : null;
          return { dir, manifest };
        });

      const projectsIn = (root: string) =>
        Effect.gen(function* () {
          if (!(yield* fs.exists(root))) {
            return [];
          }
          const entries = yield* fs.readDirectory(root);
          const dirs = yield* Effect.filter(entries, (entry) =>
            fs.stat(paths.join(root, entry)).pipe(Effect.map((info) => info.type === "Directory")),
          );
          return yield* Effect.forEach(dirs, (entry) =>
            readProject(ProjectDir.make(`${root}/${entry}`)),
          );
        });

      return {
        projects: Effect.forEach(PROJECT_ROOTS, projectsIn).pipe(Effect.map((all) => all.flat())),
        files: spawner
          .string(
            ChildProcess.make("git", [
              "ls-files",
              "--cached",
              "--others",
              "--exclude-standard",
              "-z",
            ]),
          )
          .pipe(
            Effect.map((output) => output.split("\0").filter((file) => file !== "")),
            Effect.flatMap((files) => Effect.filter(files, (file) => fs.exists(file))),
            Effect.map((files) => files.map((file) => RepoFile.make(file))),
          ),
        readConfig: Effect.gen(function* () {
          return (yield* fs.exists(CONFIG_FILE))
            ? yield* fs.readFileString(CONFIG_FILE).pipe(Effect.flatMap(decodeJson))
            : null;
        }),
        writeConfig: (config) =>
          fs.writeFileString(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`),
      };
    }),
  );
}
