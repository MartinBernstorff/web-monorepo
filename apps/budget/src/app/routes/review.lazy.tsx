import { createLazyRoute, getRouteApi, useNavigate } from "@tanstack/react-router";

import { ReviewPage } from "../../pages/budget/index.ts";
import { useScope } from "../scope.ts";
import { useShowTransactions } from "./use-show-transactions.ts";

const route = getRouteApi("/review");

export const Route = createLazyRoute("/review")({ component: ReviewRoute });

function ReviewRoute() {
  const navigate = useNavigate();
  return (
    <ReviewPage
      scope={useScope()}
      view={route.useSearch()}
      onViewChange={(search) => {
        void navigate({ to: "/review", search });
      }}
      onShowTransactions={useShowTransactions()}
      onDone={() => {
        void navigate({ to: "/budget" });
      }}
    />
  );
}
