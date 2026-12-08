import { createLazyRoute, getRouteApi } from "@tanstack/react-router";

import { TransactionsPage } from "../../pages/transactions/index.ts";
import { useScope } from "../scope.ts";
import { useShowTransactions } from "./use-show-transactions.ts";

const route = getRouteApi("/transactions");

export const Route = createLazyRoute("/transactions")({ component: TransactionsRoute });

function TransactionsRoute() {
  const { q, date } = route.useSearch();
  return (
    <TransactionsPage
      key={`${q ?? ""}|${date ?? ""}`}
      scope={useScope()}
      initialSearch={q}
      date={date}
      onShowTransactions={useShowTransactions()}
    />
  );
}
