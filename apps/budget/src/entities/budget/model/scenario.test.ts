import { describe, expect, test } from "vitest";

import {
  ScenarioSchema,
  combineScenarios,
  scenarioWithMovedCategory,
  scenarioApplication,
  scenarioWithTotal,
  scenariosUsingInput,
} from "./scenario.ts";
import type { Scenario } from "./scenario.ts";
import { BudgetLineSchema, CategorySchema, DkkSchema, InputSchema } from "./schemas.ts";
import type { BudgetLine, Category, Input, Person } from "./schemas.ts";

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

const km = InputSchema.parse({
  id: "km",
  name: "Km",
  definition: { kind: "entered", value: 1000, unit: "km/month" },
});
const price = InputSchema.parse({
  id: "price",
  name: "Price",
  definition: { kind: "entered", value: 2, unit: "kr/km" },
});
const kmTimesPrice = {
  kind: "binary",
  operator: "multiply",
  left: { kind: "input", inputId: "km" },
  right: { kind: "input", inputId: "price" },
};
const carLine = BudgetLineSchema.parse({
  id: "car-line",
  categoryId: "car",
  name: "Driving",
  order: 0,
  formula: kmTimesPrice,
});
const derivedCar = CategorySchema.parse({
  ...category("car"),
  budgets: { martin: 1000, vibeke: 1000 },
  derivedSplit: 0.5,
});

function combine(
  categories: Category[],
  scenarios: Scenario[],
  { inputs = [km, price], lines = [carLine] }: { inputs?: Input[]; lines?: BudgetLine[] } = {},
) {
  return combineScenarios({ categories, scenarios, inputs, lines });
}

function combinedRow(categories: Category[], scenarios: Scenario[], id: string) {
  const row = combine(categories, scenarios).find((entry) => entry.category.id === id);
  if (row === undefined) {
    throw new Error(`${id} missing`);
  }
  return row;
}

function scenario(
  id: string,
  fields: Partial<Record<"overrides" | "categories" | "inputs", unknown>> = {},
) {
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
    expect(budgetsOf(combine([fuel], []), "fuel")).toEqual(fuel.budgets);
  });

  test("changes from several scenarios add up on top of the real budget", () => {
    const combined = combine(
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
    const combined = combine(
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
    const combined = combine(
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

  test("an input change moves derived budgets, and each scenario gets its own share", () => {
    const combined = combine(
      [derivedCar],
      [
        scenario("cheap", { inputs: { price: { kind: "entered", value: 1, unit: "kr/km" } } }),
        scenario("far", {
          inputs: { km: { kind: "entered", value: 3000, unit: "km/month" } },
          overrides: { car: change(100, 0) },
        }),
      ],
    );

    expect(budgetsOf(combined, "car")).toEqual({ martin: 1600, vibeke: 1500 });
    expect(combined[0]?.realBudgets).toEqual(derivedCar.budgets);
    expect(combined[0]?.changes.martin).toEqual([
      { scenarioId: "cheap", amount: -500 },
      { scenarioId: "far", amount: 1100 },
    ]);
  });

  test("the last active scenario that changes an input wins", () => {
    const combined = combine(
      [derivedCar],
      [
        scenario("cheap", { inputs: { price: { kind: "entered", value: 1, unit: "kr/km" } } }),
        scenario("dear", { inputs: { price: { kind: "entered", value: 3, unit: "kr/km" } } }),
      ],
    );

    expect(budgetsOf(combined, "car")).toEqual({ martin: 1500, vibeke: 1500 });
  });

  test("a derived scenario category is computed from its lines and the scenario's inputs", () => {
    const combined = combine(
      [],
      [
        scenario("ev", {
          inputs: { km: { kind: "entered", value: 500, unit: "km/month" } },
          categories: [
            {
              id: "ev-car",
              name: "EV",
              parent: "Transport",
              type: "variable",
              budgets: { martin: 0, vibeke: 0 },
              derivedSplit: 1,
              lines: [{ ...carLine, categoryId: "ev-car" }],
            },
          ],
        }),
      ],
    );

    expect(budgetsOf(combined, "ev-car")).toEqual({ martin: 1000, vibeke: 0 });
  });
});

describe("scenariosUsingInput", () => {
  test("finds scenarios that change the input or use it in their own lines", () => {
    const changes = scenario("changes", {
      inputs: { km: { kind: "entered", value: 1, unit: "km/month" } },
    });
    const ownLine = scenario("own-line", {
      categories: [
        {
          id: "ev-car",
          name: "EV",
          parent: "Transport",
          type: "variable",
          budgets: { martin: 0, vibeke: 0 },
          derivedSplit: 1,
          lines: [{ ...carLine, categoryId: "ev-car" }],
        },
      ],
    });
    const unrelated = scenario("unrelated", { overrides: { car: change(1, 1) } });

    expect(
      scenariosUsingInput({
        inputId: price.id,
        inputs: [km, price],
        scenarios: [changes, ownLine, unrelated],
      }).map(({ id }) => id),
    ).toEqual(["own-line"]);
    expect(
      scenariosUsingInput({
        inputId: km.id,
        inputs: [km, price],
        scenarios: [changes, ownLine, unrelated],
      }).map(({ id }) => id),
    ).toEqual(["changes", "own-line"]);
  });
});

describe("scenarioWithTotal", () => {
  const fuel = category("fuel");
  const car = scenario("car", { overrides: { fuel: change(600, 0) } });

  function totalIn(target: Scenario, active: Scenario[], person: Person, total: number) {
    return scenarioWithTotal({
      scenario: target,
      row: combinedRow([fuel], active, "fuel"),
      person,
      total: DkkSchema.parse(total),
    });
  }

  test("stores the difference from the real budget and the other active scenarios", () => {
    const move = scenario("move");
    const updated = totalIn(move, [car, move], "martin", 2000);

    expect(updated.overrides).toEqual({ fuel: change(400, 0) });
    expect(budgetsOf(combine([fuel], [car, updated]), "fuel")?.martin).toBe(2000);
  });

  test("keeps the other person's change", () => {
    expect(totalIn(car, [car], "vibeke", 800).overrides).toEqual({ fuel: change(600, 300) });
  });

  test("typing the real budget back drops the override", () => {
    expect(totalIn(car, [car], "martin", 1000).overrides).toEqual({});
  });

  test("on a derived budget, stores the difference on top of the scenario's input changes", () => {
    const cheap = scenario("cheap", {
      inputs: { price: { kind: "entered", value: 1, unit: "kr/km" } },
    });
    const updated = scenarioWithTotal({
      scenario: cheap,
      row: combinedRow([derivedCar], [cheap], "car"),
      person: "martin",
      total: DkkSchema.parse(700),
    });

    expect(updated.overrides).toEqual({ car: change(200, 0) });
    expect(budgetsOf(combine([derivedCar], [updated]), "car")?.martin).toBe(700);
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
      [],
    );

    expect(moved.overrides).toEqual({ bus: { kind: "remove" } });
    expect(moved.categories).toEqual([
      {
        id: "fuel",
        name: "fuel",
        parent: "Group",
        type: "variable",
        budgets: { martin: 1600, vibeke: 400 },
        derivedSplit: null,
        lines: [],
      },
    ]);
  });

  test("a derived category stays derived, with its lines and the scenario's change as a line", () => {
    const moved = scenarioWithMovedCategory(
      scenario("ev", { overrides: { car: change(150, 50) } }),
      derivedCar,
      [carLine],
    );

    expect(moved.categories).toMatchObject([
      {
        id: "car",
        derivedSplit: 0.5,
        lines: [
          carLine,
          { name: "ev", order: 1, formula: { kind: "constant", value: 200, unit: "kr/month" } },
        ],
      },
    ]);
    expect(budgetsOf(combine([], [moved]), "car")).toEqual({ martin: 1100, vibeke: 1100 });
  });
});

describe("scenarioApplication", () => {
  test("adds changes, archives removals and turns scenario categories into real ones", () => {
    const categories: Category[] = [category("fuel"), category("bus"), category("food")];
    const edits = scenarioApplication({
      categories,
      lines: [],
      inputs: [],
      scenario: scenario("car", {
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
    });

    expect(edits.categories.map(({ after }) => after)).toMatchObject([
      { id: "fuel", budgets: { martin: 1600, vibeke: 400 } },
      { id: "bus", archived: true },
      { id: "loan", name: "Car loan", horizon: "1m", sheetOrder: 1, archived: false },
    ]);
  });

  test("changes inputs, keeps derived categories derived and adds their lines", () => {
    const ownLine = { ...carLine, id: "ev-line", categoryId: "ev-car" };
    const edits = scenarioApplication({
      categories: [derivedCar],
      lines: [carLine],
      inputs: [km, price],
      scenario: scenario("ev", {
        inputs: { price: { kind: "entered", value: 1, unit: "kr/km" } },
        overrides: { car: change(150, 50) },
        categories: [
          {
            id: "ev-car",
            name: "EV",
            parent: "Transport",
            type: "variable",
            budgets: { martin: 0, vibeke: 0 },
            derivedSplit: 1,
            lines: [ownLine],
          },
        ],
      }),
    });

    expect(edits.inputs).toEqual([
      {
        before: price,
        after: { ...price, definition: { kind: "entered", value: 1, unit: "kr/km" } },
      },
    ]);
    expect(edits.categories.map(({ after }) => after)).toMatchObject([
      { id: "ev-car", derivedSplit: 1 },
    ]);
    expect(edits.lines.map(({ after }) => after)).toMatchObject([
      {
        categoryId: "car",
        name: "ev",
        order: 1,
        formula: { kind: "constant", value: 200, unit: "kr/month" },
      },
      ownLine,
    ]);
  });
});
