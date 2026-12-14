import { describe, expect, test } from "vitest";

import {
  budgetLineAmount,
  derivedBudgetChanges,
  derivedBudgets,
  inputUsers,
  inputsById,
  parseDecimalText,
  splitFromBudgets,
} from "./derivation.ts";
import {
  BudgetLineSchema,
  BudgetsByPersonSchema,
  CategorySchema,
  FormulaSchema,
  InputIdSchema,
  InputSchema,
  MartinShareSchema,
} from "./schemas.ts";
import type { Formula, Input, Person } from "./schemas.ts";

const entered = (id: string, value: number, unit: string) =>
  InputSchema.parse({ id, name: id, definition: { kind: "entered", value, unit } });
const computed = (id: string, formula: Formula) =>
  InputSchema.parse({ id, name: id, definition: { kind: "computed", formula } });
const inputRef = (inputId: string) => ({ kind: "input", inputId });
const constant = (value: number, unit: string) => ({ kind: "constant", value, unit });
const binary = (operator: string, left: object, right: object) => ({
  kind: "binary",
  operator,
  left,
  right,
});
const asFormula = (expression: object) => FormulaSchema.parse(expression);
const times = (...ids: string[]) =>
  asFormula(
    ids.map((id): object => inputRef(id)).reduce((left, right) => binary("multiply", left, right)),
  );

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
    const divided = asFormula(binary("divide", constant(1200, "kr"), constant(2, "year")));
    expect(budgetLineAmount(divided, inputsById([]))).toMatchObject({ kind: "valid", monthly: 50 });
  });

  test("adds and subtracts amounts over different time units in kr per month", () => {
    const sum = asFormula(
      binary(
        "subtract",
        binary("add", constant(1200, "kr/year"), constant(300, "kr/quarter")),
        constant(50, "kr/month"),
      ),
    );
    expect(budgetLineAmount(sum, inputsById([]))).toMatchObject({ kind: "valid", monthly: 150 });
  });

  test("negates", () => {
    const negated = asFormula({ kind: "negate", operand: constant(30, "kr/month") });
    expect(budgetLineAmount(negated, inputsById([]))).toMatchObject({ monthly: -30 });
  });

  test.each([
    ["a unit that isn't kr per time", times("kwh"), "Gives kWh/year"],
    ["kr without a time", asFormula(constant(100, "kr")), "Gives kr,"],
    ["a missing input", times("gone"), "no longer exists"],
    [
      "division by zero",
      asFormula(binary("divide", constant(1, "kr/month"), constant(0, ""))),
      "Divides by zero",
    ],
    [
      "adding different units",
      asFormula(binary("add", constant(1, "kr/month"), inputRef("km"))),
      "Can't add km/year to kr/month",
    ],
    ["an empty formula", null, "empty"],
  ])("is invalid for %s", (_, invalid, problem) => {
    expect(budgetLineAmount(invalid, inputsById(CAR_INPUTS))).toMatchObject({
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
        { formula: asFormula(constant(6800, "kr/year")) },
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
        line("policy", "insurance", asFormula(constant(100, "kr/month"))),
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

test("derivedBudgetChanges treats a category stored before derivedSplit existed as plain", () => {
  const stored = category("rent", null, { martin: 1, vibeke: 1 });
  Reflect.deleteProperty(stored, "derivedSplit");
  expect(derivedBudgetChanges({ categories: [stored], lines: [], inputs: inputsById([]) })).toEqual(
    [],
  );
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
