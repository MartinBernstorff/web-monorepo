import { createLazyRoute, getRouteApi, useNavigate } from "@tanstack/react-router";

import { InboxPage } from "../../pages/inbox/index.ts";

const route = getRouteApi("/inbox");

export const Route = createLazyRoute("/inbox")({ component: InboxRoute });

function InboxRoute() {
  const navigate = useNavigate();
  return (
    <InboxPage
      view={route.useSearch()}
      onViewChange={(search, options) => {
        void navigate({ to: "/inbox", search, replace: options?.replace === true });
      }}
    />
  );
}
