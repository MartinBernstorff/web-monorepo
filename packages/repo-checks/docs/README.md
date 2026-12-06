# repo-checks

Repo-wide checks that rev-dep and moon cannot express on their own. Built with [Effect](https://effect.website) 4.

- `moon run repo-checks:boundaries-config`: fails unless `rev-dep.config.json` is exactly the config derived from the workspace, and every source file in the repo is inside a project. Runs before `root:boundaries`.
- `moon run repo-checks:boundaries-write`: regenerates (and formats) `rev-dep.config.json`. Run it after adding, removing or re-wiring a project.

## Layout

- `src/boundaries.ts`: pure core. Effect `Schema` for branded types and `package.json` decoding, a `Data.TaggedEnum` of problems, and the config derivation. No I/O.
- `src/workspace.ts`: the `Workspace` service, the only place that touches the file system (`FileSystem`, `Path`) and git (`effect/process`).
- `src/check-boundaries.ts`: the `check-boundaries [--write]` command (`effect/cli`). Fails with `BoundaryViolations`.
- `src/bin.ts`: wires the Node implementations (`@effect/platform-node`) and runs the command.

Tests use `@effect/vitest`; the command is tested against an in-memory `Workspace` layer.

## Details

- Only plain-path `exports` are supported (source-only packages); conditional exports fail to decode.
- `Workspace.files` lists tracked and untracked-but-not-ignored files via git, and drops files that are deleted but not yet staged.
