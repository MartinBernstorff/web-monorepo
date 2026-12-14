import { z } from "zod";

import { BudgetableTypeSchema } from "./budget-math.ts";
import { nextSheetOrder } from "./category.ts";
import {
  derivedBudgets,
  derivedSplitOf,
  inputDependsOn,
  inputsById,
  linesOf,
  referencedInputIds,
} from "./derivation.ts";
import type { InputsById } from "./derivation.ts";
import type { RowEdit } from "./row-change.ts";
import {
  BudgetLineIdSchema,
  BudgetLineNameSchema,
  BudgetLineSchema,
  BudgetsByPersonSchema,
  CategoryIdSchema,
  CategoryNameSchema,
  CategorySchema,
  DkkSchema,
  InputDefinitionSchema,
  InputIdSchema,
  MagnitudeSchema,
  MartinShareSchema,
  ParentGroupSchema,
  PersonSchema,
  SheetOrderSchema,
  UnitTextSchema,
} from "./schemas.ts";
import type {
  BudgetLine,
  Category,
  CategoryId,
  Dkk,
  Formula,
  Input,
  InputId,
  MartinShare,
  Person,
} from "./schemas.ts";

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
  derivedSplit: MartinShareSchema.nullable().default(null),
  lines: z.array(BudgetLineSchema).default([]),
});
export type ScenarioCategory = z.infer<typeof ScenarioCategorySchema>;

export const ScenarioSchema = z.object({
  id: ScenarioIdSchema,
  name: ScenarioNameSchema,
  color: ScenarioColorSchema,
  overrides: z.record(CategoryIdSchema, OverrideSchema),
  inputs: z.record(InputIdSchema, InputDefinitionSchema).default({}),
  categories: z.array(ScenarioCategorySchema),
});
export type Scenario = z.infer<typeof ScenarioSchema>;

export type ActiveScenarios = { active: readonly Scenario[]; target: Scenario | undefined };

export const NO_ACTIVE_SCENARIOS: ActiveScenarios = { active: [], target: undefined };

export function inputChangesOf(scenario: Scenario): Scenario["inputs"] {
  return scenario.inputs ?? {};
}

export function scenarioCategoryLines(category: ScenarioCategory): BudgetLine[] {
  return linesOf(category.id, category.lines ?? []);
}

export function scenarioLines(scenarios: readonly Scenario[]) {
  return scenarios.flatMap((scenario) => scenario.categories.flatMap(scenarioCategoryLines));
}

export function scenarioCategorySplit(category: ScenarioCategory): MartinShare | undefined {
  return typeof category.derivedSplit === "number" ? category.derivedSplit : undefined;
}

export function inputsWithScenarios(
  inputs: readonly Input[],
  scenarios: readonly Scenario[],
): Input[] {
  return inputs.map((input) => {
    const definition = scenarios
      .map((scenario) => inputChangesOf(scenario)[input.id])
      .findLast((candidate) => candidate !== undefined);
    return definition === undefined ? input : { ...input, definition };
  });
}

export function scenariosChangingInput(inputId: InputId, scenarios: readonly Scenario[]) {
  return scenarios.filter((scenario) => inputChangesOf(scenario)[inputId] !== undefined);
}

export function scenariosUsingInput({
  inputId,
  inputs,
  scenarios,
}: {
  inputId: InputId;
  inputs: readonly Input[];
  scenarios: readonly Scenario[];
}) {
  return scenarios.filter((scenario) => {
    const changes = inputChangesOf(scenario);
    if (changes[inputId] !== undefined) {
      return true;
    }
    const byId = inputsById(inputsWithScenarios(inputs, [scenario]));
    const formulas: Formula[] = [
      ...scenarioLines([scenario]).map((line) => line.formula),
      ...Object.values(changes).flatMap((definition) =>
        definition.kind === "computed" ? [definition.formula] : [],
      ),
    ];
    return formulas.some((formula) =>
      referencedInputIds(formula).some((usedId) => inputDependsOn(usedId, inputId, byId)),
    );
  });
}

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

function scenarioCategoryAsCategory(
  category: ScenarioCategory,
  sheetOrder: number,
  inputs: InputsById,
): Category {
  const split = scenarioCategorySplit(category);
  return CategorySchema.parse({
    ...category,
    budgets:
      split === undefined
        ? category.budgets
        : derivedBudgets({ split, lines: scenarioCategoryLines(category), inputs }),
    derivedSplit: split ?? null,
    horizon: "1m",
    sheetOrder,
  });
}

function hasInputChanges(scenario: Scenario) {
  return Object.keys(inputChangesOf(scenario)).length > 0;
}

export function combineScenarios({
  categories,
  scenarios,
  inputs,
  lines,
}: {
  categories: readonly Category[];
  scenarios: readonly Scenario[];
  inputs: readonly Input[];
  lines: readonly BudgetLine[];
}): CombinedCategory[] {
  const inputsAfter = scenarios.map((_, index) =>
    inputsById(inputsWithScenarios(inputs, scenarios.slice(0, index + 1))),
  );
  const realInputs = inputsById(inputs);
  const real = categories.map((category): CombinedCategory => {
    const changes: Record<Person, ScenarioChange[]> = { martin: [], vibeke: [] };
    const removedBy: ScenarioId[] = [];
    const split = derivedSplitOf(category);
    const derivedWith = (byId: InputsById | undefined) =>
      split === undefined || byId === undefined
        ? undefined
        : derivedBudgets({ split, lines: linesOf(category.id, lines), inputs: byId });
    for (const [index, scenario] of scenarios.entries()) {
      const override = scenario.overrides[category.id];
      if (override?.kind === "remove") {
        removedBy.push(scenario.id);
      }
      const before = hasInputChanges(scenario)
        ? derivedWith(index === 0 ? realInputs : inputsAfter[index - 1])
        : undefined;
      const after = before === undefined ? undefined : derivedWith(inputsAfter[index]);
      for (const person of PersonSchema.options) {
        const amount =
          (override?.kind === "change" ? override.amounts[person] : 0) +
          (before === undefined || after === undefined ? 0 : after[person] - before[person]);
        if (amount !== 0) {
          changes[person].push({ scenarioId: scenario.id, amount: DkkSchema.parse(amount) });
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
  const allInputs = inputsAfter.at(-1) ?? realInputs;
  let sheetOrder = nextSheetOrder(categories);
  const added = scenarios.flatMap((scenario) =>
    scenario.categories.map((category): CombinedCategory => ({
      category: scenarioCategoryAsCategory(category, sheetOrder++, allInputs),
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
  row,
  person,
  total,
}: {
  scenario: Scenario;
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
  const current = scenario.overrides[id];
  const currentAmounts = current?.kind === "change" ? current.amounts : NO_AMOUNTS;
  const amounts = {
    ...currentAmounts,
    [person]: DkkSchema.parse(currentAmounts[person] + total - row.category.budgets[person]),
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

export function scenarioWithMovedCategory(
  scenario: Scenario,
  category: Category,
  lines: readonly BudgetLine[],
): Scenario {
  const override = scenario.overrides[category.id];
  const change = override?.kind === "change" ? override.amounts : NO_AMOUNTS;
  const split = derivedSplitOf(category);
  const ownLines = split === undefined ? [] : linesOf(category.id, lines);
  const adjustment =
    split !== undefined && override?.kind === "change"
      ? [adjustmentLine(scenario, category, ownLines, override.amounts)]
      : [];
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
        derivedSplit: split ?? null,
        lines: [...ownLines, ...adjustment],
      }),
    ],
  };
}

export function scenarioChangeCount(scenario: Scenario) {
  return (
    Object.keys(scenario.overrides).length +
    Object.keys(inputChangesOf(scenario)).length +
    scenario.categories.length
  );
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

function adjustmentLine(
  scenario: Scenario,
  category: Category,
  lines: readonly BudgetLine[],
  amounts: Category["budgets"],
): BudgetLine {
  const existing = linesOf(category.id, lines);
  return {
    id: BudgetLineIdSchema.parse(crypto.randomUUID()),
    categoryId: category.id,
    name: BudgetLineNameSchema.parse(scenario.name),
    order: SheetOrderSchema.parse(Math.max(-1, ...existing.map(({ order }) => order)) + 1),
    formula: {
      kind: "constant",
      value: MagnitudeSchema.parse(amounts.martin + amounts.vibeke),
      unit: UnitTextSchema.parse("kr/month"),
    },
  };
}

export function scenarioApplication({
  categories,
  lines,
  inputs,
  scenario,
}: {
  categories: readonly Category[];
  lines: readonly BudgetLine[];
  inputs: readonly Input[];
  scenario: Scenario;
}) {
  const changes = inputChangesOf(scenario);
  const inputEdits = inputs.flatMap((input): RowEdit<Input>[] => {
    const definition = changes[input.id];
    return definition === undefined ? [] : [{ before: input, after: { ...input, definition } }];
  });
  const lineEdits: RowEdit<BudgetLine>[] = [];
  const categoryEdits = categories.flatMap((category): RowEdit<Category>[] => {
    const override = scenario.overrides[category.id];
    if (override === undefined) {
      return [];
    }
    if (override.kind === "remove") {
      return [{ before: category, after: { ...category, archived: true } }];
    }
    if (derivedSplitOf(category) !== undefined) {
      lineEdits.push({ after: adjustmentLine(scenario, category, lines, override.amounts) });
      return [];
    }
    const budgets = {
      martin: DkkSchema.parse(category.budgets.martin + override.amounts.martin),
      vibeke: DkkSchema.parse(category.budgets.vibeke + override.amounts.vibeke),
    };
    return [{ before: category, after: { ...category, budgets } }];
  });
  const firstOrder = nextSheetOrder(categories);
  const inserts = scenario.categories.map((category, index): RowEdit<Category> => {
    lineEdits.push(...scenarioCategoryLines(category).map((line) => ({ after: line })));
    return {
      after: CategorySchema.parse({
        ...category,
        derivedSplit: scenarioCategorySplit(category) ?? null,
        horizon: "1m",
        sheetOrder: SheetOrderSchema.parse(firstOrder + index),
      }),
    };
  });
  return { inputs: inputEdits, lines: lineEdits, categories: [...categoryEdits, ...inserts] };
}
