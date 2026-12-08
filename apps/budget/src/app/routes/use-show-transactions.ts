import { useNavigate } from "@tanstack/react-router";

import type { TransactionFilter } from "../../features/transaction-table/index.ts";

export function useShowTransactions(to: "/transactions" | "/inbox" = "/transactions") {
  const navigate = useNavigate();
  return (filter: TransactionFilter) => {
    void navigate({ to, search: { q: filter.search, date: filter.date } });
  };
}
