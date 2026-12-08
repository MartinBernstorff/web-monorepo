import { createLazyRoute, getRouteApi } from "@tanstack/react-router";

import { InboxPage } from "../../pages/inbox/index.ts";
import { useShowTransactions } from "./use-show-transactions.ts";

const route = getRouteApi("/inbox");

export const Route = createLazyRoute("/inbox")({ component: InboxRoute });

function InboxRoute() {
  const { q, date } = route.useSearch();
  return (
    <InboxPage
      key={`${q ?? ""}|${date ?? ""}`}
      initialSearch={q}
      date={date}
      onShowTransactions={useShowTransactions("/inbox")}
    />
  );
}
