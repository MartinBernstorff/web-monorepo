import { formatDkk, runUndoable } from "@web-monorepo/ui-lib";

import { categoryNameProblem } from "../model/category.ts";
import { invertRowChanges } from "../model/row-change.ts";
import {
  ScenarioIdSchema,
  applyScenarioToCategories,
  nextScenarioColor,
  scenarioWithMovedCategory,
  scenarioWithRemoval,
  scenarioWithTotal,
  scenarioWithoutCategory,
  scenarioWithoutOverride,
} from "../model/scenario.ts";
import type {
  CombinedCategory,
  Scenario,
  ScenarioCategory,
  ScenarioName,
} from "../model/scenario.ts";
import { OWNER_LABELS } from "../model/scope.ts";
import { CategoryIdSchema } from "../model/schemas.ts";
import type { Category, Dkk, Person } from "../model/schemas.ts";
import type { BudgetCollections } from "./collections.ts";
import { commitRowChanges, runUndoableRowChanges } from "./mutations.ts";

function scenarioContentChange(before: Scenario, after: Scenario) {
  return {
    key: before.id,
    before: { name: before.name, overrides: before.overrides, categories: before.categories },
    after: { name: after.name, overrides: after.overrides, categories: after.categories },
  };
}

function updateScenario({
  collections,
  before,
  after,
  message,
}: {
  collections: BudgetCollections;
  before: Scenario;
  after: Scenario;
  message: string;
}) {
  runUndoableRowChanges({
    collection: collections.scenarios,
    changes: [scenarioContentChange(before, after)],
    message,
  });
}

export function createScenario({
  collections,
  name,
  copyOf,
}: {
  collections: BudgetCollections;
  name: ScenarioName;
  copyOf?: Scenario;
}) {
  const scenario: Scenario = {
    id: ScenarioIdSchema.parse(crypto.randomUUID()),
    name,
    color: nextScenarioColor([...collections.scenarios.values()]),
    overrides: copyOf?.overrides ?? {},
    categories: (copyOf?.categories ?? []).map((category) => ({
      id: CategoryIdSchema.parse(crypto.randomUUID()),
      name: category.name,
      parent: category.parent,
      type: category.type,
      budgets: category.budgets,
    })),
  };
  runUndoable({
    message: copyOf === undefined ? `Created ${name}` : `Duplicated ${copyOf.name} as ${name}`,
    apply: () => {
      collections.scenarios.insert(scenario);
    },
    revert: () => {
      collections.scenarios.delete(scenario.id);
    },
  });
  return scenario;
}

export function renameScenario({
  collections,
  scenario,
  name,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  name: ScenarioName;
}) {
  if (scenario.name === name) {
    return;
  }
  updateScenario({
    collections,
    before: scenario,
    after: { ...scenario, name },
    message: `${scenario.name} renamed to ${name}`,
  });
}

export function deleteScenario({
  collections,
  scenario,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
}) {
  runUndoable({
    message: `Deleted ${scenario.name}`,
    apply: () => {
      collections.scenarios.delete(scenario.id);
    },
    revert: () => {
      collections.scenarios.insert(scenario);
    },
  });
}

export function setScenarioBudget({
  collections,
  scenario,
  activeScenarios,
  row,
  person,
  total,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  activeScenarios: readonly Scenario[];
  row: CombinedCategory;
  person: Person;
  total: Dkk;
}) {
  const { category } = row;
  if (category.budgets[person] === total) {
    return;
  }
  updateScenario({
    collections,
    before: scenario,
    after: scenarioWithTotal({ scenario, activeScenarios, row, person, total }),
    message: `${category.name} · ${OWNER_LABELS[person]} ${formatDkk(category.budgets[person])} → ${formatDkk(total)} in ${scenario.name}`,
  });
}

export function removeInScenario({
  collections,
  scenario,
  category,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  category: Pick<Category, "id" | "name">;
}) {
  updateScenario({
    collections,
    before: scenario,
    after: scenarioWithRemoval(scenario, category.id),
    message: `${category.name} removed in ${scenario.name}`,
  });
}

export function restoreInScenario({
  collections,
  scenario,
  category,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  category: Pick<Category, "id" | "name">;
}) {
  updateScenario({
    collections,
    before: scenario,
    after: scenarioWithoutOverride(scenario, category.id),
    message: `${category.name} restored in ${scenario.name}`,
  });
}

export function addScenarioCategory({
  collections,
  scenario,
  category,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  category: Omit<ScenarioCategory, "id">;
}) {
  const added = { ...category, id: CategoryIdSchema.parse(crypto.randomUUID()) };
  updateScenario({
    collections,
    before: scenario,
    after: { ...scenario, categories: [...scenario.categories, added] },
    message: `Added ${category.name} to ${scenario.name}`,
  });
  return added;
}

export function deleteScenarioCategory({
  collections,
  scenario,
  category,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  category: Pick<Category, "id" | "name">;
}) {
  updateScenario({
    collections,
    before: scenario,
    after: scenarioWithoutCategory(scenario, category.id),
    message: `Deleted ${category.name} from ${scenario.name}`,
  });
}

export function moveToScenario({
  collections,
  scenario,
  category,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  category: Category;
}) {
  const changes = [scenarioContentChange(scenario, scenarioWithMovedCategory(scenario, category))];
  const lines = [...collections.budgetLines.values()].filter(
    (line) => line.categoryId === category.id,
  );
  runUndoable({
    message: `Moved ${category.name} to ${scenario.name}`,
    apply: () => {
      if (lines.length > 0) {
        collections.budgetLines.delete(lines.map((line) => line.id));
      }
      collections.categories.delete(category.id);
      commitRowChanges(collections.scenarios, changes);
    },
    revert: () => {
      commitRowChanges(collections.scenarios, invertRowChanges(changes));
      collections.categories.insert(category);
      if (lines.length > 0) {
        collections.budgetLines.insert(lines);
      }
    },
  });
}

export function applyScenarioProblem(categories: readonly Category[], scenario: Scenario) {
  return scenario.categories
    .map((category) => categoryNameProblem(categories, category.name))
    .find((problem) => problem !== undefined);
}

export function applyScenario({
  collections,
  scenario,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
}) {
  const { changes, inserts } = applyScenarioToCategories(
    [...collections.categories.values()],
    scenario,
  );
  runUndoable({
    message: `Applied ${scenario.name} to the real budget`,
    apply: () => {
      commitRowChanges(collections.categories, changes);
      if (inserts.length > 0) {
        collections.categories.insert(inserts);
      }
      collections.scenarios.delete(scenario.id);
    },
    revert: () => {
      commitRowChanges(collections.categories, invertRowChanges(changes));
      if (inserts.length > 0) {
        collections.categories.delete(inserts.map((category) => category.id));
      }
      collections.scenarios.insert(scenario);
    },
  });
}
