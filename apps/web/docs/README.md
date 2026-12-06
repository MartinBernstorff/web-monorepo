# web

Minimal React (Vite) app consuming `@web-monorepo/ui-lib`. Start it with `moon run web:dev`.

## Devtools (dev only)

TanStack Devtools (`@tanstack/devtools-vite` + `src/app/devtools.tsx`) runs only under `moon run web:dev`; production builds strip it.

- **Alt+Shift+click** any element to open its source (file:line:column) in your editor. Works for `ui-lib` components too. The editor is found by `launch-editor`: the running editor, or the one named in `LAUNCH_EDITOR` (e.g. `code`, `cursor`).
- **Cmd/Ctrl+Shift+O** toggles the devtools panel.
