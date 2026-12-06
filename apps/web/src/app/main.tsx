import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "@web-monorepo/ui-lib/styles.css";

import { App } from "./app.tsx";

const Devtools = lazy(async () => {
  const module = await import("./devtools.tsx");
  return { default: module.Devtools };
});

const rootElement = document.querySelector("#root");
if (rootElement === null) {
  throw new Error("Missing #root element");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
    {import.meta.env.DEV ? (
      <Suspense fallback={null}>
        <Devtools />
      </Suspense>
    ) : undefined}
  </StrictMode>,
);
