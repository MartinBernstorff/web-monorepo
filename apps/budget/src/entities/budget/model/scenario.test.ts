import { describe, expect, test } from "vitest";

import {
  ScenarioSchema,
  applyScenarioToCategories,
  combineScenarios,
  scenarioWithMovedCategory,
  scenarioWithTotal,
} from "./scenario.ts";
import type { Scenario } from "./scenario.ts";
import { CategorySchema, DkkSchema } from "./schemas.ts";
import type { Category, Person } from "./schemas.ts";

function category(id: string) {
  return CategorySchema.parse({
    id,
    name: id,
    parent: "Group",
    type: "variable",
    horizon: "3m",
    budgets: { martin: 1000, vibeke: 500 },
    sheetOrder: 0,
  });
}

function combinedRow(categories: Category[], scenarios: Scenario[], id: string) {
  const row = combineScenarios(categories, scenarios).find((entry) => entry.category.id === id);
  if (row === undefined) {
    throw new Error(`${id} missing`);
  }
  return row;
}

function scenario(id: string, fields: Partial<Record<"overrides" | "categories", unknown>> = {}) {
  return ScenarioSchema.parse({
    id,
    name: id,
    color: "orange",
    overrides: {},
    categories: [],
    ...fields,
  });
}

const change = (martin: number, vibeke: number) => ({
  kind: "change",
  amounts: { martin, vibeke },
});

const budgetsOf = (combined: ReturnType<typeof combineScenarios>, id: string) =>
  combined.find((row) => row.category.id === id)?.category.budgets;

describe("combineScenarios", () => {
  const fuel = category("fuel");

  test("without scenarios, the combined budget is the real budget", () => {
    expect(budgetsOf(combineScenarios([fuel], []), "fuel")).toEqual(fuel.budgets);
  });

  test("changes from several scenarios add up on top of the real budget", () => {
    const combined = combineScenarios(
      [fuel],
      [
        scenario("car", { overrides: { fuel: change(600, 0) } }),
        scenario("move", { overrides: { fuel: change(400, 300) } }),
      ],
    );

    expect(budgetsOf(combined, "fuel")).toEqual({ martin: 2000, vibeke: 800 });
    expect(combined[0]?.changes.martin.map((entry) => entry.scenarioId)).toEqual(["car", "move"]);
    expect(combined[0]?.changes.vibeke.map((entry) => entry.scenarioId)).toEqual(["move"]);
  });

  test("a removal sets the category to 0 even when another scenario changes it", () => {
    const combined = combineScenarios(
      [fuel],
      [
        scenario("car", { overrides: { fuel: change(600, 0) } }),
        scenario("bike", { overrides: { fuel: { kind: "remove" } } }),
      ],
    );

    expect(budgetsOf(combined, "fuel")).toEqual({ martin: 0, vibeke: 0 });
    expect(combined[0]?.removedBy).toEqual(["bike"]);
  });

  test("scenario categories appear as monthly categories without a real budget", () => {
    const combined = combineScenarios(
      [fuel],
      [
        scenario("kid", {
          categories: [
            {
              id: "daycare",
              name: "Daycare",
              parent: "Kids",
              type: "fixed",
              budgets: { martin: 1700, vibeke: 1700 },
            },
          ],
        }),
      ],
    );
    const daycare = combined.find((row) => row.category.id === "daycare");

    expect(daycare).toMatchObject({
      addedBy: "kid",
      realBudgets: undefined,
      category: { horizon: "1m", budgets: { martin: 1700, vibeke: 1700 } },
    });
  });
});

describe("scenarioWithTotal", () => {
  const fuel = category("fuel");
  const car = scenario("car", { overrides: { fuel: change(600, 0) } });

  function totalIn(target: Scenario, active: Scenario[], person: Person, total: number) {
    return scenarioWithTotal({
      scenario: target,
      activeScenarios: active,
      row: combinedRow([fuel], active, "fuel"),
      person,
      total: DkkSchema.parse(total),
    });
  }

  test("stores the difference from the real budget and the other active scenarios", () => {
    const move = scenario("move");
    const updated = totalIn(move, [car, move], "martin", 2000);

    expect(updated.overrides).toEqual({ fuel: change(400, 0) });
    expect(budgetsOf(combineScenarios([fuel], [car, updated]), "fuel")?.martin).toBe(2000);
  });

  test("keeps the other person's change", () => {
    expect(totalIn(car, [car], "vibeke", 800).overrides).toEqual({ fuel: change(600, 300) });
  });

  test("typing the real budget back drops the override", () => {
    expect(totalIn(car, [car], "martin", 1000).overrides).toEqual({});
  });

  test("sets the budget of the scenario's own categories directly", () => {
    const kid = scenario("kid", {
      categories: [
        {
          id: "daycare",
          name: "Daycare",
          parent: "Kids",
          type: "fixed",
          budgets: { martin: 1, vibeke: 2 },
        },
      ],
    });
    const updated = scenarioWithTotal({
      scenario: kid,
      activeScenarios: [kid],
      row: combinedRow([], [kid], "daycare"),
      person: "martin",
      total: DkkSchema.parse(1700),
    });

    expect(updated.categories.map((entry) => entry.budgets)).toEqual([{ martin: 1700, vibeke: 2 }]);
  });
});

describe("scenarioWithMovedCategory", () => {
  test("keeps the scenario's own change in the moved budget and drops its override", () => {
    const moved = scenarioWithMovedCategory(
      scenario("car", { overrides: { fuel: change(600, -100), bus: { kind: "remove" } } }),
      category("fuel"),
    );

    expect(moved.overrides).toEqual({ bus: { kind: "remove" } });
    expect(moved.categories).toEqual([
      {
        id: "fuel",
        name: "fuel",
        parent: "Group",
        type: "variable",
        budgets: { martin: 1600, vibeke: 400 },
      },
    ]);
  });
});

describe("applyScenarioToCategories", () => {
  test("adds changes, archives removals and turns scenario categories into real ones", () => {
    const categories: Category[] = [category("fuel"), category("bus"), category("food")];
    const { changes, inserts } = applyScenarioToCategories(
      categories,
      scenario("car", {
        overrides: { fuel: change(600, -100), bus: { kind: "remove" } },
        categories: [
          {
            id: "loan",
            name: "Car loan",
            parent: "Transport",
            type: "debt",
            budgets: { martin: 1600, vibeke: 1600 },
          },
        ],
      }),
    );

    expect(changes.map(({ key, after }) => ({ key, after }))).toEqual([
      { key: "fuel", after: { budgets: { martin: 1600, vibeke: 400 } } },
      { key: "bus", after: { archived: true } },
    ]);
    expect(inserts).toMatchObject([
      { id: "loan", name: "Car loan", horizon: "1m", sheetOrder: 1, archived: false },
    ]);
  });
});
