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

## Adding a project

1. Create `apps/<name>` or `packages/<name>` with a `package.json`, `tsconfig.json` extending `../../tsconfig.base.json`, a `moon.yml`, and a `docs/` folder.
2. Register it in `.moon/workspace.yml` under `projects`.
3. If an app consumes a package, add it as a `workspace:*` dependency, list it under `dependsOn` in the app's `moon.yml`, and add the package's `src/**/*` to the app's `sources` file group.

## Conventions

- Use conventional commits.

## UI conventions

UI components come from `@web-monorepo/ui-lib` (shadcn Base UI + kibo-ui, styled with Tailwind). See `packages/ui-lib/docs/README.md` for adding components and wiring an app's styles.

- Every action has a hotkey, including buttons. Use `HotkeyButton` for it; register other shortcuts with `useHotkey` from `@tanstack/react-hotkeys`, never a hand-rolled `keydown` listener.
  - The hotkey _presses_ the button (pressed state on keydown, click on keyup) rather than calling the action directly, so the user sees what happened. `HotkeyButton` does this.
  - When the action has a clear affordance, show the shortcut with the shadcn `Kbd` component. Never show it on mobile (`useIsMobile`). `HotkeyButton` does both.
- Destructive actions (delete, discard, anything irreversible) are shown in red and require confirmation. Use `DestructiveActionButton`.
- Hover states are CSS only (Tailwind `hover:`), never JavaScript (`onMouseEnter`/`onMouseLeave` + state): JS hover lags. oxlint rejects mouse-hover props on DOM elements.
- Avoid UI reflow whenever reasonable: reserve space for content that loads or appears late.
