import { createLazyRoute, getRouteApi, useNavigate } from "@tanstack/react-router";

import { TransactionsPage } from "../../pages/transactions/index.ts";
import { useScope } from "../scope.ts";

const route = getRouteApi("/transactions");

export const Route = createLazyRoute("/transactions")({ component: TransactionsRoute });

function TransactionsRoute() {
  const navigate = useNavigate();
  return (
    <TransactionsPage
      scope={useScope()}
      view={route.useSearch()}
      onViewChange={(search, options) => {
        void navigate({ to: "/transactions", search, replace: options?.replace === true });
      }}
    />
  );
}
