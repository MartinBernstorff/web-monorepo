# ui-lib

Shared React UI components. Source-only: consumers import `src/index.ts` directly.

## Styling (shared Tailwind config)

Tailwind v4 is configured in CSS. `src/styles.css` is the shared config: theme tokens, plugins, and an `@source` for ui-lib's own files. To use it in an app:

1. Add `tailwindcss` and `@tailwindcss/vite` as devDependencies and `tailwindcss()` to the Vite `plugins`.
2. `import "@web-monorepo/ui-lib/styles.css";` in the app entry (`src/app/main.tsx`).
3. Add `"types": ["vite/client"]` to the app's `tsconfig.json` so the CSS import typechecks.

## Components

- `src/components/ui/`: shadcn components, Base UI variant (`base-nova` style).
- `src/components/kibo-ui/`: kibo-ui components (built on the shadcn ones).
- `src/components/*.tsx`: our components that enforce the UI conventions in `AGENTS.md` (`HotkeyButton`, `DestructiveActionButton`).

Add components with the shadcn CLI from this directory; `components.json` registers kibo-ui as `@kibo-ui`:

```sh
pnpm exec shadcn add <component>          # shadcn, e.g. dialog
pnpm exec shadcn add @kibo-ui/<component> # kibo-ui, e.g. @kibo-ui/status
```

Generated imports use the `#ui/*` subpath import (`package.json` `imports`), so they resolve from any app. Then export the component from `src/index.ts` and run `moon run :phase-1` to format and fix lint.
