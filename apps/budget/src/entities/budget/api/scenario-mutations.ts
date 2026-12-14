import { formatDkk, runUndoable } from "@web-monorepo/ui-lib";

import { categoryNameProblem } from "../model/category.ts";
import { invertRowChanges } from "../model/row-change.ts";
import {
  circularReference,
  derivedBudgets,
  inputsById,
  splitFromBudgets,
} from "../model/derivation.ts";
import {
  ScenarioIdSchema,
  inputChangesOf,
  inputsWithScenarios,
  nextScenarioColor,
  scenarioWithMovedCategory,
  scenarioApplication,
  scenarioCategoryLines,
  scenarioCategorySplit,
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
import {
  BudgetLineIdSchema,
  BudgetLineNameSchema,
  CategoryIdSchema,
  MagnitudeSchema,
  SheetOrderSchema,
  UnitTextSchema,
} from "../model/schemas.ts";
import type {
  BudgetLine,
  BudgetLineName,
  Category,
  CategoryId,
  Dkk,
  Formula,
  Input,
  InputDefinition,
  MartinShare,
  Person,
} from "../model/schemas.ts";
import type { BudgetCollections } from "./collections.ts";
import { nextFreeName, runUndoableDerivationEdit } from "./derivation-mutations.ts";
import type { FormulaProblem } from "./derivation-mutations.ts";
import { commitRowChanges, runUndoableRowChanges } from "./mutations.ts";

function scenarioContentChange(before: Scenario, after: Scenario) {
  return {
    key: before.id,
    before: {
      name: before.name,
      overrides: before.overrides,
      inputs: inputChangesOf(before),
      categories: before.categories,
    },
    after: {
      name: after.name,
      overrides: after.overrides,
      inputs: inputChangesOf(after),
      categories: after.categories,
    },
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
    inputs: copyOf === undefined ? {} : inputChangesOf(copyOf),
    categories: (copyOf?.categories ?? []).map((category) => {
      const id = CategoryIdSchema.parse(crypto.randomUUID());
      return {
        id,
        name: category.name,
        parent: category.parent,
        type: category.type,
        budgets: category.budgets,
        derivedSplit: scenarioCategorySplit(category) ?? null,
        lines: scenarioCategoryLines(category).map((line) => ({
          id: BudgetLineIdSchema.parse(crypto.randomUUID()),
          categoryId: id,
          name: line.name,
          order: line.order,
          formula: line.formula,
        })),
      };
    }),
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
  row,
  person,
  total,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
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
    after: scenarioWithTotal({ scenario, row, person, total }),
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
  category: Omit<ScenarioCategory, "id" | "derivedSplit" | "lines">;
}) {
  const added: ScenarioCategory = {
    ...category,
    id: CategoryIdSchema.parse(crypto.randomUUID()),
    derivedSplit: null,
    lines: [],
  };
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
  const lines = [...collections.budgetLines.values()].filter(
    (line) => line.categoryId === category.id,
  );
  const changes = [
    scenarioContentChange(scenario, scenarioWithMovedCategory(scenario, category, lines)),
  ];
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
  const edits = scenarioApplication({
    categories: [...collections.categories.values()],
    lines: [...collections.budgetLines.values()],
    inputs: [...collections.inputs.values()],
    scenario,
  });
  runUndoableDerivationEdit({
    collections,
    message: `Applied ${scenario.name} to the real budget`,
    ...edits,
    scenarios: [{ before: scenario }],
  });
}

function realInput(collections: BudgetCollections, input: Input) {
  return collections.inputs.get(input.id) ?? input;
}

export function setScenarioInput({
  collections,
  scenario,
  input,
  definition,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  input: Input;
  definition: InputDefinition;
}): FormulaProblem | undefined {
  if (definition.kind === "computed") {
    const inputs = inputsById(inputsWithScenarios([...collections.inputs.values()], [scenario]));
    const circular = circularReference(input.id, definition.formula, inputs);
    if (circular !== undefined) {
      return { kind: "circular", input: circular };
    }
  }
  const changes = inputChangesOf(scenario);
  if (JSON.stringify(changes[input.id] ?? input.definition) === JSON.stringify(definition)) {
    return undefined;
  }
  const isReal =
    JSON.stringify(realInput(collections, input).definition) === JSON.stringify(definition);
  const others = Object.fromEntries(Object.entries(changes).filter(([id]) => id !== input.id));
  updateScenario({
    collections,
    before: scenario,
    after: { ...scenario, inputs: isReal ? others : { ...others, [input.id]: definition } },
    message: `${input.name} changed in ${scenario.name}`,
  });
  return undefined;
}

export function restoreScenarioInput({
  collections,
  scenario,
  input,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  input: Input;
}) {
  setScenarioInput({
    collections,
    scenario,
    input,
    definition: realInput(collections, input).definition,
  });
}

function editScenarioCategory({
  collections,
  scenario,
  categoryId,
  message,
  edit,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  categoryId: CategoryId;
  message: (category: ScenarioCategory) => string;
  edit: (category: ScenarioCategory) => ScenarioCategory;
}) {
  const category = scenario.categories.find((candidate) => candidate.id === categoryId);
  if (category === undefined) {
    return;
  }
  const after = edit(category);
  if (JSON.stringify(after) === JSON.stringify(category)) {
    return;
  }
  updateScenario({
    collections,
    before: scenario,
    after: {
      ...scenario,
      categories: scenario.categories.map((candidate) =>
        candidate.id === categoryId ? after : candidate,
      ),
    },
    message: message(category),
  });
}

export function makeScenarioCategoryDerived({
  collections,
  scenario,
  categoryId,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  categoryId: CategoryId;
}) {
  editScenarioCategory({
    collections,
    scenario,
    categoryId,
    message: (category) => `${category.name} is now derived in ${scenario.name}`,
    edit: (category) =>
      scenarioCategorySplit(category) === undefined
        ? {
            ...category,
            derivedSplit: splitFromBudgets(category.budgets),
            lines: [
              {
                id: BudgetLineIdSchema.parse(crypto.randomUUID()),
                categoryId,
                name: BudgetLineNameSchema.parse("Budget"),
                order: SheetOrderSchema.parse(0),
                formula: {
                  kind: "constant",
                  value: MagnitudeSchema.parse(category.budgets.martin + category.budgets.vibeke),
                  unit: UnitTextSchema.parse("kr/month"),
                },
              },
            ],
          }
        : category,
  });
}

export function makeScenarioCategoryPlain({
  collections,
  scenario,
  categoryId,
  activeScenarios,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  categoryId: CategoryId;
  activeScenarios: readonly Scenario[];
}) {
  const inputs = inputsById(inputsWithScenarios([...collections.inputs.values()], activeScenarios));
  editScenarioCategory({
    collections,
    scenario,
    categoryId,
    message: (category) => `${category.name} is now plain in ${scenario.name}`,
    edit: (category) => {
      const split = scenarioCategorySplit(category);
      return split === undefined
        ? category
        : {
            ...category,
            budgets: derivedBudgets({ split, lines: scenarioCategoryLines(category), inputs }),
            derivedSplit: null,
            lines: [],
          };
    },
  });
}

export function setScenarioDerivedSplit({
  collections,
  scenario,
  categoryId,
  split,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  categoryId: CategoryId;
  split: MartinShare;
}) {
  editScenarioCategory({
    collections,
    scenario,
    categoryId,
    message: (category) =>
      `${category.name} · Martin pays ${Math.round(split * 100)} % in ${scenario.name}`,
    edit: (category) => ({ ...category, derivedSplit: split }),
  });
}

export function addScenarioLine({
  collections,
  scenario,
  categoryId,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  categoryId: CategoryId;
}) {
  const owner = scenario.categories.find((category) => category.id === categoryId);
  const existing = owner === undefined ? [] : scenarioCategoryLines(owner);
  const line: BudgetLine = {
    id: BudgetLineIdSchema.parse(crypto.randomUUID()),
    categoryId,
    name: BudgetLineNameSchema.parse(
      nextFreeName(
        existing.map(({ name }) => name),
        "Line",
      ),
    ),
    order: SheetOrderSchema.parse(Math.max(-1, ...existing.map(({ order }) => order)) + 1),
    formula: null,
  };
  editScenarioCategory({
    collections,
    scenario,
    categoryId,
    message: (category) => `${category.name} · added ${line.name} in ${scenario.name}`,
    edit: (category) => ({ ...category, lines: [...scenarioCategoryLines(category), line] }),
  });
  return line;
}

function editScenarioLine({
  collections,
  scenario,
  line,
  after,
  message,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  line: BudgetLine;
  after: BudgetLine | undefined;
  message: string;
}) {
  editScenarioCategory({
    collections,
    scenario,
    categoryId: line.categoryId,
    message: () => message,
    edit: (category) => ({
      ...category,
      lines: scenarioCategoryLines(category).flatMap((candidate) => {
        if (candidate.id === line.id) {
          return after === undefined ? [] : [after];
        }
        return [candidate];
      }),
    }),
  });
}

export function renameScenarioLine({
  collections,
  scenario,
  line,
  name,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  line: BudgetLine;
  name: BudgetLineName;
}) {
  editScenarioLine({
    collections,
    scenario,
    line,
    after: { ...line, name },
    message: `${line.name} renamed to ${name} in ${scenario.name}`,
  });
}

export function setScenarioLineFormula({
  collections,
  scenario,
  line,
  formula,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  line: BudgetLine;
  formula: Formula;
}) {
  editScenarioLine({
    collections,
    scenario,
    line,
    after: { ...line, formula },
    message: `${line.name} changed in ${scenario.name}`,
  });
}

export function deleteScenarioLine({
  collections,
  scenario,
  line,
}: {
  collections: BudgetCollections;
  scenario: Scenario;
  line: BudgetLine;
}) {
  editScenarioLine({
    collections,
    scenario,
    line,
    after: undefined,
    message: `Deleted ${line.name} in ${scenario.name}`,
  });
}
