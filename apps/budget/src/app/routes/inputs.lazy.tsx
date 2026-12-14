import { createLazyRoute, getRouteApi, useNavigate } from "@tanstack/react-router";

import { InputsPage } from "../../pages/inputs/index.ts";

const route = getRouteApi("/inputs");

export const Route = createLazyRoute("/inputs")({ component: InputsRoute });

function InputsRoute() {
  const { input } = route.useSearch();
  const navigate = useNavigate();
  return (
    <InputsPage
      focusedInputId={input}
      onOpenCategory={(categoryId) => {
        void navigate({ to: "/budget", search: { category: categoryId } });
      }}
    />
  );
}
