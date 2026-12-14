import { createLazyRoute, getRouteApi, useNavigate } from "@tanstack/react-router";

import { InputsPage } from "../../pages/inputs/index.ts";
import { scenarioViewOf } from "../../widgets/scenario-bar/index.ts";

const route = getRouteApi("/inputs");

export const Route = createLazyRoute("/inputs")({ component: InputsRoute });

function InputsRoute() {
  const { input, scenarios, editing } = route.useSearch();
  const scenarioView = { scenarios, editing };
  const navigate = useNavigate();
  return (
    <InputsPage
      focusedInputId={input}
      scenarioView={scenarioView}
      onScenarioViewChange={(next) => {
        void navigate({ to: "/inputs", search: { ...next, input } });
      }}
      onOpenCategory={(categoryId) => {
        void navigate({ to: "/budget", search: { ...scenarioView, category: categoryId } });
      }}
      onOpenScenario={(scenarioId) => {
        void navigate({ to: "/budget", search: scenarioViewOf([scenarioId]) });
      }}
    />
  );
}
