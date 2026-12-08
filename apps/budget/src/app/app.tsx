import { RouterProvider, createBrowserHistory } from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";
import { ActionToastProvider } from "@web-monorepo/ui-lib";
import { useState } from "react";

import {
  BudgetCollectionsProvider,
  SAMPLE_TODAY,
  TodayProvider,
  toIsoDate,
} from "../entities/budget/index.ts";
import type { BudgetCollections, SheetSync } from "../entities/budget/index.ts";
import { createAppRouter } from "./router.tsx";

export function App({
  collections,
  sync,
  history,
}: {
  collections: BudgetCollections;
  sync?: SheetSync | undefined;
  history?: RouterHistory | undefined;
}) {
  const [today] = useState(() => toIsoDate(sync === undefined ? SAMPLE_TODAY : new Date()));
  const [router] = useState(() =>
    createAppRouter({ sync, history: history ?? createBrowserHistory() }),
  );
  return (
    <BudgetCollectionsProvider value={collections}>
      <TodayProvider value={today}>
        <ActionToastProvider>
          <RouterProvider router={router} />
        </ActionToastProvider>
      </TodayProvider>
    </BudgetCollectionsProvider>
  );
}
