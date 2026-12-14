import { describe, expect, test } from "vitest";

import { inputsById } from "./derivation.ts";
import type { Evaluation } from "./derivation.ts";
import { formatFormula, formulaSteps, parseFormulaText } from "./formula-text.ts";
import { FormulaSchema, InputSchema } from "./schemas.ts";

const entered = (id: string, name: string, value: number, unit: string) =>
  InputSchema.parse({ id, name, definition: { kind: "entered", value, unit } });

const INPUTS = [
  entered("km", "Car km", 12000, "km/year"),
  entered("consumption", "Car consumption", 0.18, "kWh/km"),
  entered("price", "Electricity price", 2.5, "kr/kWh"),
  entered("second", "2nd car km", 5000, "km/year"),
];
const BY_ID = inputsById(INPUTS);

const input = (inputId: string) => ({ kind: "input", inputId });
const constant = (value: number, unit = "") => ({ kind: "constant", value, unit });
const binary = (operator: string, left: object, right: object) => ({
  kind: "binary",
  operator,
  left,
  right,
});

describe("parseFormulaText", () => {
  test.each([
    ["", null],
    ["{car km}", input("km")],
    ["4,5 kr/kWh", constant(4.5, "kr/kWh")],
    ["6.800 kr/year", constant(6800, "kr/year")],
    ["{Car km}*{Car consumption}", binary("multiply", input("km"), input("consumption"))],
    [
      "{Car km} * 0,5 kr/km - 100 kr/year",
      binary(
        "subtract",
        binary("multiply", input("km"), constant(0.5, "kr/km")),
        constant(100, "kr/year"),
      ),
    ],
    [
      "({Car km} + {2nd car km}) × {Car consumption}",
      binary("multiply", binary("add", input("km"), input("second")), input("consumption")),
    ],
    ["{Car km} / 2 / 3", binary("divide", binary("divide", input("km"), constant(2)), constant(3))],
    ["-2 * -{Car km}", binary("multiply", constant(-2), { kind: "negate", operand: input("km") })],
  ])("parses %j", (text, expected) => {
    expect(parseFormulaText(text, INPUTS)).toEqual({
      kind: "formula",
      formula: FormulaSchema.parse(expected),
    });
  });

  test.each([
    ["{Car km} *", "Finish with an input or a number."],
    ["({Car km} + 1 km/year", "Close the ( with )."],
    ["{Car k", "Close the input's name with }."],
  ])("calls %j unfinished", (text, problem) => {
    expect(parseFormulaText(text, INPUTS)).toMatchObject({ problem, incomplete: true });
  });

  test.each([
    ["{Petrol} * 2", "No input named Petrol.", 0, 8],
    ["car km * 2", "Put input names in braces, like {Car km}.", 0, 6],
    ["{Car km} {Electricity price}", "Put an operator like * or + before this.", 9, 28],
    ["{Car km} * * 2", "Put an input or a number before this.", 11, 12],
    ["{Car km})", "This ) has no matching (.", 8, 9],
    ["{Car k * 2", "Close the input's name with }.", 0, 6],
  ])("points at the mistake in %j", (text, problem, start, end) => {
    expect(parseFormulaText(text, INPUTS)).toEqual({
      kind: "problem",
      problem,
      start,
      end,
      incomplete: false,
    });
  });
});

test.each([
  "{Car km} * {Car consumption} * {Electricity price}",
  "({Car km} + {2nd car km}) * 0,18 kWh/km",
  "{Car km} - ({2nd car km} - 1.000 km/year)",
  "{Car km} / ({Car consumption} * 2)",
  "6.800 kr/year + 340 kr/quarter",
  "-{Car km} * -2,5",
])("formatFormula round-trips %j", (text) => {
  expect(reformatted(text)).toBe(text);
});

function reformatted(text: string) {
  const parsed = parseFormulaText(text, INPUTS);
  return parsed.kind === "formula" ? formatFormula(parsed.formula, BY_ID) : parsed.problem;
}

function quantityOf(evaluation: Evaluation | undefined) {
  return evaluation?.kind === "ok" ? evaluation.quantity : evaluation?.kind;
}

test("formulaSteps shows the open group's value where the running total can't be added up yet", () => {
  const steps = formulaSteps("3.000 kr/year + ({Car km} * 1 kr/km", INPUTS, BY_ID);
  expect(steps.map(({ running, isInsideGroup }) => [quantityOf(running), isInsideGroup])).toEqual([
    [{ value: 3000, unit: { kr: 1, year: -1 } }, false],
    [{ value: 12000, unit: { km: 1, year: -1 } }, true],
    [{ value: 15000, unit: { kr: 1, year: -1 } }, false],
  ]);
});

test("formulaSteps keeps a running total after each value", () => {
  const steps = formulaSteps("{Car km} * ({Car consumption} + 0,02 kWh/km", INPUTS, BY_ID);
  expect(
    steps.map(({ operators, value, running }) => ({
      operators,
      value: quantityOf(value),
      running: quantityOf(running),
    })),
  ).toEqual([
    {
      operators: "",
      value: { value: 12000, unit: { km: 1, year: -1 } },
      running: { value: 12000, unit: { km: 1, year: -1 } },
    },
    {
      operators: "× (",
      value: { value: 0.18, unit: { kWh: 1, km: -1 } },
      running: { value: 2160, unit: { kWh: 1, year: -1 } },
    },
    {
      operators: "+",
      value: { value: 0.02, unit: { kWh: 1, km: -1 } },
      running: { value: 2400, unit: { kWh: 1, year: -1 } },
    },
  ]);
});
