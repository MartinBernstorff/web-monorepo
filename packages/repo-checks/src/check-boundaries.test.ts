import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer, Schema } from "effect";
import { deriveRevDepConfig, PackageJson, ProjectDir, RepoFile } from "./boundaries.ts";
import type { Problem, Project, RevDepConfig } from "./boundaries.ts";
import { BoundaryViolations, run } from "./check-boundaries.ts";
import { Workspace } from "./workspace.ts";
import type { WorkspaceError } from "./workspace.ts";

const decodePackageJson = Schema.decodeUnknownSync(PackageJson);

const projects: readonly Project[] = [
  {
    dir: ProjectDir.make("apps/web"),
    manifest: decodePackageJson({ name: "@repo/web" }),
  },
];

/** An in-memory workspace; returns the configs written to it. */
const inMemoryWorkspace = (options: {
  readonly config: unknown;
  readonly files: readonly string[];
}) => {
  const written: RevDepConfig[] = [];
  const layer = Layer.succeed(Workspace, {
    projects: Effect.succeed(projects),
    files: Effect.succeed(options.files.map((file) => RepoFile.make(file))),
    readConfig: Effect.succeed(options.config),
    writeConfig: (config) => Effect.sync(() => written.push(config)),
  });
  return { layer, written };
};

const validConfig = deriveRevDepConfig(projects).config;

/** The problems a run failed with; none when it succeeded. */
const problemsOf = (effect: Effect.Effect<void, BoundaryViolations | WorkspaceError>) =>
  effect.pipe(
    Effect.as<readonly Problem[]>([]),
    Effect.catchTag("BoundaryViolations", (error) => Effect.succeed(error.problems)),
  );

describe("check-boundaries", () => {
  it.effect("succeeds without writing when the workspace matches its config", () =>
    Effect.gen(function* () {
      const workspace = inMemoryWorkspace({ config: validConfig, files: ["apps/web/a.ts"] });

      const exit = yield* run({ write: false }).pipe(Effect.provide(workspace.layer), Effect.exit);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(workspace.written).toStrictEqual([]);
    }),
  );

  it.effect("fails with every problem when the config is out of date", () =>
    Effect.gen(function* () {
      const workspace = inMemoryWorkspace({ config: null, files: ["stray.ts"] });

      const problems = yield* run({ write: false }).pipe(
        Effect.provide(workspace.layer),
        problemsOf,
      );

      expect(problems.map((problem) => problem._tag)).toStrictEqual([
        "UncoveredFile",
        "MissingWorkspace",
        "ConfigDrift",
      ]);
      expect(workspace.written).toStrictEqual([]);
    }),
  );

  it.effect("--write regenerates the config and succeeds when nothing else is wrong", () =>
    Effect.gen(function* () {
      const workspace = inMemoryWorkspace({ config: null, files: [] });

      const exit = yield* run({ write: true }).pipe(Effect.provide(workspace.layer), Effect.exit);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(workspace.written).toStrictEqual([validConfig]);
    }),
  );

  it.effect("--write still fails on problems regenerating cannot fix", () =>
    Effect.gen(function* () {
      const workspace = inMemoryWorkspace({ config: null, files: ["stray.ts"] });

      const problems = yield* run({ write: true }).pipe(
        Effect.provide(workspace.layer),
        problemsOf,
      );

      expect(problems.map((problem) => problem._tag)).toStrictEqual(["UncoveredFile"]);
      expect(workspace.written).toStrictEqual([validConfig]);
    }),
  );
});
