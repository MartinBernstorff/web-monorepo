import { createLazyRoute, getRouteApi, useNavigate } from "@tanstack/react-router";

import { DashboardPage } from "../../pages/dashboard/index.ts";
import { useScope } from "../scope.ts";
import { useShowTransactions } from "./use-show-transactions.ts";

const route = getRouteApi("/");

export const Route = createLazyRoute("/")({ component: DashboardRoute });

function DashboardRoute() {
  const { category } = route.useSearch();
  const navigate = useNavigate();
  return (
    <DashboardPage
      scope={useScope()}
      detailCategoryId={category}
      onDetailCategoryChange={(next) => {
        void navigate({ to: "/", search: { category: next } });
      }}
      onShowBudget={(type) => {
        void navigate({ to: "/budget", search: { type } });
      }}
      onShowInbox={() => {
        void navigate({ to: "/inbox" });
      }}
      onShowTransactions={useShowTransactions()}
    />
  );
}
