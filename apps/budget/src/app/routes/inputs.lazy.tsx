import { createLazyRoute, getRouteApi } from "@tanstack/react-router";

import { InputsPage } from "../../pages/inputs/index.ts";

const route = getRouteApi("/inputs");

export const Route = createLazyRoute("/inputs")({ component: InputsRoute });

function InputsRoute() {
  const { input } = route.useSearch();
  return <InputsPage focusedInputId={input} />;
}
