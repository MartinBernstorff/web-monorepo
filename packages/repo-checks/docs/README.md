# repo-checks

Repo-wide checks that rev-dep and moon cannot express on their own.

- `moon run repo-checks:boundaries-config`: fails unless `rev-dep.config.json` is exactly the config derived from the workspace, and every source file in the repo is inside a project. Runs before `root:boundaries`.
- `moon run repo-checks:boundaries-write`: regenerates `rev-dep.config.json`. Run it after adding, removing or re-wiring a project.

The derivation is a pure function in `src/boundaries.ts`; `src/check-boundaries.ts` does the file system and git I/O.
