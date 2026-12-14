import { z } from "zod";

import { ScenarioIdSchema } from "../../../entities/budget/index.ts";
import type { Scenario, ScenarioId } from "../../../entities/budget/index.ts";

export const ScenarioViewSchema = z.object({
  scenarios: z.array(ScenarioIdSchema).optional(),
  editing: ScenarioIdSchema.optional(),
});
export type ScenarioView = z.infer<typeof ScenarioViewSchema>;

export function resolveScenarioView(view: ScenarioView, scenarios: readonly Scenario[]) {
  const active = (view.scenarios ?? []).flatMap((id) => {
    const scenario = scenarios.find((candidate) => candidate.id === id);
    return scenario === undefined ? [] : [scenario];
  });
  const target = active.find((scenario) => scenario.id === view.editing) ?? active.at(-1);
  return { active, target };
}

export function scenarioViewOf(active: readonly ScenarioId[], editing?: ScenarioId): ScenarioView {
  return active.length === 0 ? {} : { scenarios: [...active], editing: editing ?? active.at(-1) };
}

type ResolvedScenarioView = ReturnType<typeof resolveScenarioView>;

export function toggleScenario({ active, target }: ResolvedScenarioView, id: ScenarioId) {
  const activeIds = active.map((scenario) => scenario.id);
  if (activeIds.includes(id)) {
    return scenarioViewOf(
      activeIds.filter((activeId) => activeId !== id),
      target?.id === id ? undefined : target?.id,
    );
  }
  return scenarioViewOf([...activeIds, id], target?.id ?? id);
}

export function editScenario({ active }: ResolvedScenarioView, id: ScenarioId) {
  const activeIds = active.map((scenario) => scenario.id);
  return scenarioViewOf(activeIds.includes(id) ? activeIds : [...activeIds, id], id);
}
