import { describe, expect, test } from "vitest";

import {
  budgetLineAmount,
  derivedBudgetChanges,
  derivedBudgets,
  inputUsers,
  inputsById,
  parseDecimalText,
  parseFactorText,
  splitFromBudgets,
} from "./derivation.ts";
import {
  BudgetLineSchema,
  BudgetsByPersonSchema,
  CategorySchema,
  FormulaSchema,
  InputIdSchema,
  InputNameSchema,
  InputSchema,
  MartinShareSchema,
} from "./schemas.ts";
import type { Formula, Input, Person } from "./schemas.ts";

const entered = (id: string, value: number, unit: string) =>
  InputSchema.parse({ id, name: id, definition: { kind: "entered", value, unit } });
const computed = (id: string, formula: Formula) =>
  InputSchema.parse({ id, name: id, definition: { kind: "computed", formula } });
const times = (...ids: string[]) =>
  FormulaSchema.parse(
    ids.map((inputId) => ({ operation: "multiply", term: { kind: "input", inputId } })),
  );
const constant = (value: number, unit: string) =>
  FormulaSchema.parse([{ operation: "multiply", term: { kind: "constant", value, unit } }]);

const CAR_INPUTS = [
  entered("km", 15000, "km/year"),
  entered("consumption", 0.2, "kWh/km"),
  computed("kwh", times("km", "consumption")),
  entered("price", 2.5, "kr/kWh"),
];

function line(id: string, categoryId: string, formula: Formula) {
  return BudgetLineSchema.parse({ id, categoryId, name: id, order: 0, formula });
}

function category(id: string, derivedSplit: number | null, budgets: Record<Person, number>) {
  return CategorySchema.parse({
    id,
    name: id,
    parent: "Transport",
    type: "variable",
    horizon: "1m",
    budgets,
    sheetOrder: 0,
    derivedSplit,
  });
}

describe("budgetLineAmount", () => {
  test("multiplies through computed inputs and converts to kr per month", () => {
    const amount = budgetLineAmount(times("kwh", "price"), inputsById(CAR_INPUTS));
    expect(amount).toMatchObject({ kind: "valid", monthly: 625 });
  });

  test("divides", () => {
    const formula = FormulaSchema.parse([
      ...constant(1200, "kr"),
      { operation: "divide", term: { kind: "constant", value: 2, unit: "year" } },
    ]);
    expect(budgetLineAmount(formula, inputsById([]))).toMatchObject({ kind: "valid", monthly: 50 });
  });

  test.each([
    ["a unit that isn't kr per time", times("kwh"), "Gives kWh/year"],
    ["kr without a time", constant(100, "kr"), "Gives kr,"],
    ["a missing input", times("gone"), "no longer exists"],
    [
      "division by zero",
      [
        ...constant(1, "kr/month"),
        { operation: "divide", term: { kind: "constant", value: 0, unit: "" } },
      ],
      "Divides by zero",
    ],
  ])("is invalid for %s", (_, formula, problem) => {
    expect(budgetLineAmount(FormulaSchema.parse(formula), inputsById(CAR_INPUTS))).toMatchObject({
      kind: "invalid",
      problem: expect.stringContaining(problem),
    });
  });

  test("is invalid when inputs are computed from each other", () => {
    const inputs = inputsById([computed("a", times("b")), computed("b", times("a"))]);
    expect(budgetLineAmount(times("a"), inputs)).toMatchObject({ kind: "invalid" });
  });
});

describe("derivedBudgets", () => {
  test("sums valid lines, counts invalid ones as 0 and splits the rounded total", () => {
    const budgets = derivedBudgets({
      split: MartinShareSchema.parse(0.3),
      lines: [
        { formula: times("kwh", "price") },
        { formula: constant(6800, "kr/year") },
        { formula: times("kwh") },
      ],
      inputs: inputsById(CAR_INPUTS),
    });
    expect(budgets).toEqual({ martin: 358, vibeke: 834 });
  });
});

describe("derivedBudgetChanges", () => {
  test("lists only derived categories whose stored budgets are stale", () => {
    const changes = derivedBudgetChanges({
      categories: [
        category("car", 0.5, { martin: 0, vibeke: 0 }),
        category("insurance", 0.5, { martin: 50, vibeke: 50 }),
        category("rent", null, { martin: 1, vibeke: 1 }),
      ],
      lines: [
        line("charging", "car", times("kwh", "price")),
        line("policy", "insurance", constant(100, "kr/month")),
      ],
      inputs: inputsById(CAR_INPUTS),
    });
    expect(changes).toEqual([
      {
        key: "car",
        before: { budgets: { martin: 0, vibeke: 0 } },
        after: { budgets: { martin: 313, vibeke: 312 } },
      },
    ]);
  });
});

test("inputUsers finds categories that use an input through computed inputs", () => {
  const users = inputUsers({
    inputId: InputIdSchema.parse("km"),
    inputs: inputsById(CAR_INPUTS),
    lines: [line("charging", "car", times("kwh", "price")), line("other", "house", times("price"))],
  });
  expect(users.inputs.map((input: Input) => input.id)).toEqual(["kwh"]);
  expect([...users.categoryIds]).toEqual(["car"]);
});

test.each([
  [{ martin: 300, vibeke: 100 }, 0.75],
  [{ martin: 0, vibeke: 0 }, 0.5],
  [{ martin: 100, vibeke: -50 }, 1],
])("splitFromBudgets(%j) is %d", (budgets, share) => {
  expect(splitFromBudgets(BudgetsByPersonSchema.parse(budgets))).toBe(share);
});

test.each([
  ["0,18", 0.18],
  ["0.18", 0.18],
  ["15.000", 15000],
  ["15.000,5", 15000.5],
  ["2 500", 2500],
  ["abc", undefined],
])("parseDecimalText(%j) is %s", (text, value) => {
  expect(parseDecimalText(text)).toBe(value);
});

test.each([
  ["12 month/year", { kind: "constant", value: 12, unit: "month/year" }],
  ["0,2", { kind: "constant", value: 0.2, unit: "" }],
  ["PRICE", { kind: "input", inputId: "price" }],
])("parseFactorText(%j)", (text, term) => {
  expect(parseFactorText(text, CAR_INPUTS)).toEqual({
    kind: "factor",
    factor: { operation: "multiply", term },
  });
});

test("parseFactorText prefers an input whose name starts with a number", () => {
  const secondCar = entered("second-car", 5000, "km/year");
  expect(
    parseFactorText("2nd car km", [{ ...secondCar, name: InputNameSchema.parse("2nd car km") }]),
  ).toEqual({
    kind: "factor",
    factor: { operation: "multiply", term: { kind: "input", inputId: "second-car" } },
  });
});

test("parseFactorText names an unknown input", () => {
  expect(parseFactorText("Petrol price", CAR_INPUTS)).toEqual({
    kind: "problem",
    problem: "No input named Petrol price.",
  });
});
