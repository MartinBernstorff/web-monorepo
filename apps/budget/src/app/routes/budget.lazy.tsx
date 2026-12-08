import { createLazyRoute, getRouteApi, useNavigate } from "@tanstack/react-router";

import { BudgetPage } from "../../pages/budget/index.ts";
import { useScope } from "../scope.ts";
import { useShowTransactions } from "./use-show-transactions.ts";

const route = getRouteApi("/budget");

export const Route = createLazyRoute("/budget")({ component: BudgetRoute });

function BudgetRoute() {
  const { category, detail, ...view } = route.useSearch();
  const navigate = useNavigate();
  return (
    <BudgetPage
      scope={useScope()}
      view={view}
      onViewChange={(next, options) => {
        void navigate({
          to: "/budget",
          search: { ...next, category, detail },
          replace: options?.replace === true,
        });
      }}
      detailCategoryId={category}
      onDetailCategoryChange={(next) => {
        void navigate({ to: "/budget", search: { ...view, category: next } });
      }}
      detailTableView={detail ?? {}}
      onDetailTableViewChange={(next, options) => {
        void navigate({
          to: "/budget",
          search: {
            ...view,
            category,
            detail: Object.values(next).some((value) => value !== undefined) ? next : undefined,
          },
          replace: options?.replace === true,
        });
      }}
      onShowTransactions={useShowTransactions()}
    />
  );
}
