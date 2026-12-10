import { createLazyRoute, getRouteApi, useNavigate } from "@tanstack/react-router";

import { ComparePage } from "../../pages/compare/index.ts";
import { useScope } from "../scope.ts";
import { useShowTransactions } from "./use-show-transactions.ts";

const route = getRouteApi("/compare");

export const Route = createLazyRoute("/compare")({ component: CompareRoute });

function CompareRoute() {
  const { category, detail, chart, ...view } = route.useSearch();
  const navigate = useNavigate();
  return (
    <ComparePage
      scope={useScope()}
      view={view}
      onViewChange={(next) => {
        void navigate({ to: "/compare", search: { ...next, category, detail, chart } });
      }}
      detailCategoryId={category}
      onDetailCategoryChange={(next) => {
        void navigate({ to: "/compare", search: { ...view, category: next } });
      }}
      detailTableView={detail ?? {}}
      onDetailTableViewChange={(next, options) => {
        void navigate({
          to: "/compare",
          search: {
            ...view,
            category,
            detail: Object.values(next).some((value) => value !== undefined) ? next : undefined,
            chart,
          },
          replace: options?.replace === true,
        });
      }}
      detailChartView={chart ?? {}}
      onDetailChartViewChange={(next) => {
        void navigate({
          to: "/compare",
          search: {
            ...view,
            category,
            detail,
            chart: Object.values(next).some((value) => value !== undefined) ? next : undefined,
          },
        });
      }}
      onShowTransactions={useShowTransactions()}
    />
  );
}
