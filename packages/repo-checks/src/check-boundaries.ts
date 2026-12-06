// `check-boundaries [--write]`: checks that rev-dep.config.json is exactly the config derived
// from the workspace and that every source file belongs to a project. `--write` regenerates
// the config instead, and still fails on problems regenerating cannot fix.
import { Console, Data, Effect } from "effect";
import { Command, Flag } from "effect/cli";
import { checkBoundaries, formatProblem, isFixedByRegenerating } from "./boundaries.ts";
import type { Problem } from "./boundaries.ts";
import { Workspace } from "./workspace.ts";

export class BoundaryViolations extends Data.TaggedError("BoundaryViolations")<{
  readonly problems: readonly Problem[];
}> {
  override get message() {
    return `${this.problems.length} boundary problem(s); see above.`;
  }
}

const report = (problems: readonly Problem[]) =>
  Effect.gen(function* () {
    for (const problem of problems) {
      yield* Console.error(`✖ ${formatProblem(problem)}`);
    }
    if (problems.length > 0) {
      return yield* new BoundaryViolations({ problems });
    }
  });

export const run = ({ write }: { readonly write: boolean }) =>
  Effect.gen(function* () {
    const workspace = yield* Workspace;
    const projects = yield* workspace.projects;
    const { config, problems } = checkBoundaries({
      projects,
      actualConfig: yield* workspace.readConfig,
      files: yield* workspace.files,
    });

    if (write) {
      yield* workspace.writeConfig(config);
      yield* Console.log("Wrote rev-dep.config.json.");
      return yield* report(problems.filter((problem) => !isFixedByRegenerating(problem)));
    }
    yield* report(problems);
    yield* Console.log(
      `✔ rev-dep.config.json covers all ${projects.length} projects and every source file.`,
    );
  });

export const command = Command.make(
  "check-boundaries",
  {
    write: Flag.Boolean("write").pipe(
      Flag.withDescription("Regenerate rev-dep.config.json instead of checking it."),
      Flag.withDefault(false),
    ),
  },
  run,
);
