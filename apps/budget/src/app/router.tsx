import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";
import { z } from "zod";

import {
  BudgetableTypeSchema,
  CategoryIdSchema,
  IsoDateSchema,
  SearchQuerySchema,
} from "../entities/budget/index.ts";
import type { SheetSync } from "../entities/budget/index.ts";
import { AppShell } from "./app-shell.tsx";

const rootRoute = createRootRouteWithContext<{ sync: SheetSync | undefined }>()({
  component: function Root() {
    const { sync } = rootRoute.useRouteContext();
    return (
      <AppShell sync={sync}>
        <Outlet />
      </AppShell>
    );
  },
});

const transactionSearch = z.object({
  q: SearchQuerySchema.optional(),
  date: IsoDateSchema.optional(),
});

const categorySearch = z.object({ category: CategoryIdSchema.optional() });

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: categorySearch,
}).lazy(async () => (await import("./routes/dashboard.lazy.tsx")).Route);

const budgetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/budget",
  validateSearch: categorySearch.extend({
    type: BudgetableTypeSchema.optional(),
  }),
}).lazy(async () => (await import("./routes/budget.lazy.tsx")).Route);

const transactionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/transactions",
  validateSearch: transactionSearch,
}).lazy(async () => (await import("./routes/transactions.lazy.tsx")).Route);

const inboxRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/inbox",
  validateSearch: transactionSearch,
}).lazy(async () => (await import("./routes/inbox.lazy.tsx")).Route);

const routeTree = rootRoute.addChildren([
  dashboardRoute,
  budgetRoute,
  transactionsRoute,
  inboxRoute,
]);

export function createAppRouter({
  sync,
  history,
}: {
  sync: SheetSync | undefined;
  history: RouterHistory;
}) {
  return createRouter({ routeTree, context: { sync }, history });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
