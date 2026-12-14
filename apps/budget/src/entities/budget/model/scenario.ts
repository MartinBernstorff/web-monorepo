import { z } from "zod";

import { BudgetableTypeSchema } from "./budget-math.ts";
import { nextSheetOrder } from "./category.ts";
import type { RowChange } from "./row-change.ts";
import {
  BudgetsByPersonSchema,
  CategoryIdSchema,
  CategoryNameSchema,
  CategorySchema,
  DkkSchema,
  ParentGroupSchema,
  PersonSchema,
  SheetOrderSchema,
} from "./schemas.ts";
import type { Category, CategoryId, Dkk, Person } from "./schemas.ts";

export const ScenarioIdSchema = z.string().min(1).brand<"ScenarioId">();
export type ScenarioId = z.infer<typeof ScenarioIdSchema>;

export const ScenarioNameSchema = z.string().trim().min(1).brand<"ScenarioName">();
export type ScenarioName = z.infer<typeof ScenarioNameSchema>;

export const ScenarioColorSchema = z.enum(["orange", "violet", "teal", "pink", "blue", "lime"]);
export type ScenarioColor = z.infer<typeof ScenarioColorSchema>;

export const OverrideSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("change"), amounts: BudgetsByPersonSchema }),
  z.object({ kind: z.literal("remove") }),
]);
export type Override = z.infer<typeof OverrideSchema>;

export const ScenarioCategorySchema = z.object({
  id: CategoryIdSchema,
  name: CategoryNameSchema,
  parent: ParentGroupSchema,
  type: BudgetableTypeSchema,
  budgets: BudgetsByPersonSchema,
});
export type ScenarioCategory = z.infer<typeof ScenarioCategorySchema>;

export const ScenarioSchema = z.object({
  id: ScenarioIdSchema,
  name: ScenarioNameSchema,
  color: ScenarioColorSchema,
  overrides: z.record(CategoryIdSchema, OverrideSchema),
  categories: z.array(ScenarioCategorySchema),
});
export type Scenario = z.infer<typeof ScenarioSchema>;

type Budgets = Category["budgets"];
const NO_AMOUNTS: Budgets = { martin: DkkSchema.parse(0), vibeke: DkkSchema.parse(0) };

export type ScenarioChange = { scenarioId: ScenarioId; amount: Dkk };

export type CombinedCategory = {
  category: Category;
  realBudgets: Budgets | undefined;
  changes: Record<Person, ScenarioChange[]>;
  removedBy: ScenarioId[];
  addedBy: ScenarioId | undefined;
};

function scenarioCategoryAsCategory(category: ScenarioCategory, sheetOrder: number): Category {
  return CategorySchema.parse({ ...category, horizon: "1m", sheetOrder });
}

export function combineScenarios(
  categories: readonly Category[],
  scenarios: readonly Scenario[],
): CombinedCategory[] {
  const real = categories.map((category): CombinedCategory => {
    const changes: Record<Person, ScenarioChange[]> = { martin: [], vibeke: [] };
    const removedBy: ScenarioId[] = [];
    for (const scenario of scenarios) {
      const override = scenario.overrides[category.id];
      if (override?.kind === "remove") {
        removedBy.push(scenario.id);
      } else if (override?.kind === "change") {
        for (const person of PersonSchema.options) {
          if (override.amounts[person] !== 0) {
            changes[person].push({ scenarioId: scenario.id, amount: override.amounts[person] });
          }
        }
      }
    }
    const combined = (person: Person) =>
      DkkSchema.parse(
        removedBy.length > 0
          ? 0
          : changes[person].reduce(
              (total: number, change) => total + change.amount,
              category.budgets[person],
            ),
      );
    return {
      category: {
        ...category,
        budgets: { martin: combined("martin"), vibeke: combined("vibeke") },
      },
      realBudgets: category.budgets,
      changes,
      removedBy,
      addedBy: undefined,
    };
  });
  let sheetOrder = nextSheetOrder(categories);
  const added = scenarios.flatMap((scenario) =>
    scenario.categories.map((category): CombinedCategory => ({
      category: scenarioCategoryAsCategory(category, sheetOrder++),
      realBudgets: undefined,
      changes: { martin: [], vibeke: [] },
      removedBy: [],
      addedBy: scenario.id,
    })),
  );
  return [...real, ...added];
}

export function scenarioWithTotal({
  scenario,
  activeScenarios,
  row,
  person,
  total,
}: {
  scenario: Scenario;
  activeScenarios: readonly Scenario[];
  row: Pick<CombinedCategory, "category" | "realBudgets">;
  person: Person;
  total: Dkk;
}): Scenario {
  const { id } = row.category;
  if (row.realBudgets === undefined) {
    return {
      ...scenario,
      categories: scenario.categories.map((candidate) =>
        candidate.id === id
          ? { ...candidate, budgets: { ...candidate.budgets, [person]: total } }
          : candidate,
      ),
    };
  }
  const fromOthers = activeScenarios
    .filter((other) => other.id !== scenario.id)
    .reduce((sum, other) => {
      const override = other.overrides[id];
      return sum + (override?.kind === "change" ? override.amounts[person] : 0);
    }, 0);
  const current = scenario.overrides[id];
  const amounts = {
    ...(current?.kind === "change" ? current.amounts : NO_AMOUNTS),
    [person]: DkkSchema.parse(total - row.realBudgets[person] - fromOthers),
  };
  const others = withoutOverride(scenario.overrides, id);
  return {
    ...scenario,
    overrides:
      amounts.martin === 0 && amounts.vibeke === 0
        ? others
        : { ...others, [id]: { kind: "change", amounts } },
  };
}

export function scenarioWithRemoval(scenario: Scenario, categoryId: CategoryId): Scenario {
  return { ...scenario, overrides: { ...scenario.overrides, [categoryId]: { kind: "remove" } } };
}

function withoutOverride(overrides: Scenario["overrides"], categoryId: CategoryId) {
  return Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== categoryId));
}

export function scenarioWithoutOverride(scenario: Scenario, categoryId: CategoryId): Scenario {
  return { ...scenario, overrides: withoutOverride(scenario.overrides, categoryId) };
}

export function scenarioWithoutCategory(scenario: Scenario, categoryId: CategoryId): Scenario {
  return {
    ...scenario,
    categories: scenario.categories.filter((category) => category.id !== categoryId),
  };
}

export function scenarioWithMovedCategory(scenario: Scenario, category: Category): Scenario {
  const override = scenario.overrides[category.id];
  const change = override?.kind === "change" ? override.amounts : NO_AMOUNTS;
  return {
    ...scenario,
    overrides: withoutOverride(scenario.overrides, category.id),
    categories: [
      ...scenario.categories,
      ScenarioCategorySchema.parse({
        id: category.id,
        name: category.name,
        parent: category.parent,
        type: category.type,
        budgets: {
          martin: category.budgets.martin + change.martin,
          vibeke: category.budgets.vibeke + change.vibeke,
        },
      }),
    ],
  };
}

export function scenarioChangeCount(scenario: Scenario) {
  return Object.keys(scenario.overrides).length + scenario.categories.length;
}

export function nextScenarioColor(scenarios: readonly Scenario[]): ScenarioColor {
  const used = new Set(scenarios.map((scenario) => scenario.color));
  return (
    ScenarioColorSchema.options.find((color) => !used.has(color)) ??
    ScenarioColorSchema.options[scenarios.length % ScenarioColorSchema.options.length] ??
    "orange"
  );
}

export function scenarioNameProblem(
  scenarios: readonly Pick<Scenario, "id" | "name">[],
  name: string,
  renamingId?: ScenarioId,
) {
  if (name.trim() === "") {
    return "Enter a name.";
  }
  const taken = scenarios.find(
    (scenario) =>
      scenario.id !== renamingId && scenario.name.toLowerCase() === name.trim().toLowerCase(),
  );
  return taken === undefined ? undefined : `${taken.name} already exists.`;
}

export function applyScenarioToCategories(categories: readonly Category[], scenario: Scenario) {
  const changes = categories.flatMap((category): RowChange<CategoryId, Category>[] => {
    const override = scenario.overrides[category.id];
    if (override === undefined) {
      return [];
    }
    if (override.kind === "remove") {
      return [
        { key: category.id, before: { archived: category.archived }, after: { archived: true } },
      ];
    }
    const budgets = {
      martin: DkkSchema.parse(category.budgets.martin + override.amounts.martin),
      vibeke: DkkSchema.parse(category.budgets.vibeke + override.amounts.vibeke),
    };
    return [{ key: category.id, before: { budgets: category.budgets }, after: { budgets } }];
  });
  const firstOrder = nextSheetOrder(categories);
  const inserts = scenario.categories.map((category, index) =>
    CategorySchema.parse({
      ...category,
      horizon: "1m",
      sheetOrder: SheetOrderSchema.parse(firstOrder + index),
    }),
  );
  return { changes, inserts };
}
