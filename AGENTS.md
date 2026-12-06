# Agent instructions

TypeScript-only monorepo of purely-frontend web apps and shared packages. moon + pnpm.

## Layout

- `apps/<app>`: deployable web apps (React + Vite).
- `packages/<pkg>`: shared packages (e.g. `packages/ui-lib`). Source-only: apps import package TypeScript source directly via the package's `exports`; there is no build step.
- `docs/`: repo-wide docs. Each project also has its own `docs/` folder.

## Tasks

- Always run tasks through moon, never the underlying tool directly. This runs dependencies and caches aggressively. E.g. `moon run web:test`, not `vitest`.
- `moon run :phase-1`: fast checks, auto-fixes lint and formatting. Run before committing.
- `moon run :full`: everything (typecheck, lint, format, test, build), check-only.
- `moon ci`: what CI runs (all tasks affected by the change, except those marked `runInCI: false`).
- `moon run web:dev`: start the web app dev server.

## CI

- `.github/workflows/ci.yml` runs `moon ci`. Pin every action to a full commit SHA with the version in a trailing comment (`uses: owner/action@<sha> # vX.Y.Z`); renovate keeps them updated.
- Workflows are linted by `moon run root:actionlint`. actionlint and other CLI tools are pinned in `.prototools` (proto plugins live in `.proto/plugins/`).
- Renovate (`renovate.json`) runs weekdays at 09:00 Europe/Copenhagen and auto-merges once CI is green.
- GitHub repo settings (squash-only, required `checks`, delete branch on merge, auto-merge) are applied by `scripts/configure-github-repo.sh`.

## Adding a project

1. Create `apps/<name>` or `packages/<name>` with a `package.json`, `tsconfig.json` extending `../../tsconfig.base.json`, a `moon.yml`, and a `docs/` folder.
2. Register it in `.moon/workspace.yml` under `projects`.
3. If an app consumes a package, add it as a `workspace:*` dependency, list it under `dependsOn` in the app's `moon.yml`, and add the package's `src/**/*` to the app's `sources` file group.

## Conventions

- Use conventional commits.
