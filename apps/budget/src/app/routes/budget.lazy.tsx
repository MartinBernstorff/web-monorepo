import { createLazyRoute, getRouteApi, useNavigate } from "@tanstack/react-router";

import { BudgetPage } from "../../pages/budget/index.ts";
import { useScope } from "../scope.ts";
import { useShowTransactions } from "./use-show-transactions.ts";

const route = getRouteApi("/budget");

export const Route = createLazyRoute("/budget")({ component: BudgetRoute });

function BudgetRoute() {
  const { type, category } = route.useSearch();
  const navigate = useNavigate();
  return (
    <BudgetPage
      scope={useScope()}
      typeFilter={type}
      onTypeFilterChange={(next) => {
        void navigate({ to: "/budget", search: (previous) => ({ ...previous, type: next }) });
      }}
      detailCategoryId={category}
      onDetailCategoryChange={(next) => {
        void navigate({ to: "/budget", search: (previous) => ({ ...previous, category: next }) });
      }}
      onShowTransactions={useShowTransactions()}
    />
  );
}
