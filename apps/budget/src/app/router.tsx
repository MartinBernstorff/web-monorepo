import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";
import { z } from "zod";

import { CategoryIdSchema, InputIdSchema } from "../entities/budget/index.ts";
import type { SheetSync } from "../entities/budget/index.ts";
import { TransactionViewSchema } from "../features/transaction-table/index.ts";
import { BudgetViewSchema, ReviewViewSchema } from "../pages/budget/index.ts";
import { CompareViewSchema } from "../pages/compare/index.ts";
import { ChartViewSchema } from "../widgets/category-detail/index.ts";
import { ScenarioViewSchema } from "../widgets/scenario-bar/index.ts";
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

const transactionSearch = TransactionViewSchema;

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/budget", replace: true });
  },
});

const budgetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/budget",
  validateSearch: BudgetViewSchema.extend(ScenarioViewSchema.shape).extend({
    category: CategoryIdSchema.optional(),
    detail: TransactionViewSchema.optional(),
    chart: ChartViewSchema.optional(),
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

const reviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/review",
  validateSearch: ReviewViewSchema,
}).lazy(async () => (await import("./routes/review.lazy.tsx")).Route);

const compareRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/compare",
  validateSearch: CompareViewSchema.extend({
    category: CategoryIdSchema.optional(),
    detail: TransactionViewSchema.optional(),
    chart: ChartViewSchema.optional(),
  }),
}).lazy(async () => (await import("./routes/compare.lazy.tsx")).Route);

const inputsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/inputs",
  validateSearch: z.object({ input: InputIdSchema.optional() }).extend(ScenarioViewSchema.shape),
}).lazy(async () => (await import("./routes/inputs.lazy.tsx")).Route);

const routeTree = rootRoute.addChildren([
  indexRoute,
  budgetRoute,
  transactionsRoute,
  inboxRoute,
  reviewRoute,
  compareRoute,
  inputsRoute,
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
