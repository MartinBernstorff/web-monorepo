import type { RowChange } from "./row-change.ts";
import { DkkSchema, MagnitudeSchema, MartinShareSchema, UnitTextSchema } from "./schemas.ts";
import type {
  BudgetLine,
  Category,
  CategoryId,
  Factor,
  Formula,
  Input,
  InputId,
  MartinShare,
} from "./schemas.ts";
import { DIMENSIONLESS, formatUnit, krPerMonth, multiplyUnits, parseUnit } from "./units.ts";
import type { Quantity } from "./units.ts";

export type InputsById = ReadonlyMap<InputId, Input>;

export function inputsById(inputs: readonly Input[]): InputsById {
  return new Map(inputs.map((input) => [input.id, input]));
}

export type Evaluation =
  | { kind: "ok"; quantity: Quantity }
  | { kind: "missing-input" }
  | { kind: "circular"; input: Input }
  | { kind: "not-a-number" };

function evaluateInputVisiting(
  input: Input,
  inputs: InputsById,
  visiting: ReadonlySet<InputId>,
): Evaluation {
  if (visiting.has(input.id)) {
    return { kind: "circular", input };
  }
  const { definition } = input;
  if (definition.kind === "entered") {
    return {
      kind: "ok",
      quantity: { value: definition.value, unit: parseUnit(definition.unit) },
    };
  }
  return evaluateFormulaVisiting(definition.formula, inputs, new Set([...visiting, input.id]));
}

function evaluateFormulaVisiting(
  formula: Formula,
  inputs: InputsById,
  visiting: ReadonlySet<InputId>,
): Evaluation {
  let quantity: Quantity = { value: 1, unit: DIMENSIONLESS };
  for (const { operation, term } of formula) {
    let factor: Quantity;
    if (term.kind === "constant") {
      factor = { value: term.value, unit: parseUnit(term.unit) };
    } else {
      const input = inputs.get(term.inputId);
      if (input === undefined) {
        return { kind: "missing-input" };
      }
      const evaluation = evaluateInputVisiting(input, inputs, visiting);
      if (evaluation.kind !== "ok") {
        return evaluation;
      }
      factor = evaluation.quantity;
    }
    const power = operation === "divide" ? -1 : 1;
    quantity = {
      value: power === 1 ? quantity.value * factor.value : quantity.value / factor.value,
      unit: multiplyUnits(quantity.unit, factor.unit, power),
    };
  }
  return Number.isFinite(quantity.value) ? { kind: "ok", quantity } : { kind: "not-a-number" };
}

export function evaluateFormula(formula: Formula, inputs: InputsById) {
  return evaluateFormulaVisiting(formula, inputs, new Set());
}

export function evaluateInput(input: Input, inputs: InputsById) {
  return evaluateInputVisiting(input, inputs, new Set());
}

export type LineAmount =
  | { kind: "valid"; quantity: Quantity; monthly: number }
  | { kind: "invalid"; problem: string; quantity?: Quantity };

export function evaluationProblem(evaluation: Exclude<Evaluation, { kind: "ok" }>) {
  switch (evaluation.kind) {
    case "missing-input":
      return "Uses an input that no longer exists.";
    case "circular":
      return `${evaluation.input.name} is computed from itself.`;
    case "not-a-number":
      return "Divides by zero.";
  }
}

export function budgetLineAmount(formula: Formula, inputs: InputsById): LineAmount {
  const evaluation = evaluateFormula(formula, inputs);
  if (evaluation.kind !== "ok") {
    return { kind: "invalid", problem: evaluationProblem(evaluation) };
  }
  const { quantity } = evaluation;
  const monthly = krPerMonth(quantity);
  if (monthly === undefined) {
    const unit = formatUnit(quantity.unit);
    return {
      kind: "invalid",
      quantity,
      problem: `Gives ${unit === "" ? "a number without a unit" : unit}, needs kr per time, like kr/month or kr/year.`,
    };
  }
  return { kind: "valid", quantity, monthly };
}

export function linesOf(categoryId: CategoryId, lines: readonly BudgetLine[]) {
  return lines
    .filter((line) => line.categoryId === categoryId)
    .toSorted((a, b) => a.order - b.order);
}

export function invalidLineCount(
  categoryId: CategoryId,
  lines: readonly BudgetLine[],
  inputs: InputsById,
) {
  return linesOf(categoryId, lines).filter(
    (line) => budgetLineAmount(line.formula, inputs).kind === "invalid",
  ).length;
}

export function derivedBudgets({
  split,
  lines,
  inputs,
}: {
  split: MartinShare;
  lines: readonly Pick<BudgetLine, "formula">[];
  inputs: InputsById;
}) {
  const total = Math.round(
    lines.reduce((sum, line) => {
      const amount = budgetLineAmount(line.formula, inputs);
      return sum + (amount.kind === "valid" ? amount.monthly : 0);
    }, 0),
  );
  const martin = Math.round(total * split);
  return { martin: DkkSchema.parse(martin), vibeke: DkkSchema.parse(total - martin) };
}

export function derivedBudgetChanges({
  categories,
  lines,
  inputs,
}: {
  categories: readonly Category[];
  lines: readonly BudgetLine[];
  inputs: InputsById;
}): RowChange<CategoryId, Category>[] {
  return categories.flatMap((category) => {
    if (category.derivedSplit === null) {
      return [];
    }
    const budgets = derivedBudgets({
      split: category.derivedSplit,
      lines: linesOf(category.id, lines),
      inputs,
    });
    const unchanged =
      budgets.martin === category.budgets.martin && budgets.vibeke === category.budgets.vibeke;
    return unchanged
      ? []
      : [{ key: category.id, before: { budgets: category.budgets }, after: { budgets } }];
  });
}

export function splitFromBudgets(budgets: Category["budgets"]) {
  const total = budgets.martin + budgets.vibeke;
  const share = total === 0 ? 0.5 : budgets.martin / total;
  return MartinShareSchema.parse(Math.min(1, Math.max(0, share)));
}

export function inputDependsOn(inputId: InputId, target: InputId, inputs: InputsById): boolean {
  const seen = new Set<InputId>();
  const visit = (id: InputId): boolean => {
    if (id === target) {
      return true;
    }
    if (seen.has(id)) {
      return false;
    }
    seen.add(id);
    const definition = inputs.get(id)?.definition;
    return (
      definition?.kind === "computed" &&
      referencedInputIds(definition.formula).some((usedId) => visit(usedId))
    );
  };
  return visit(inputId);
}

export function circularReference(inputId: InputId, formula: Formula, inputs: InputsById) {
  return referencedInputIds(formula)
    .map((usedId) => inputs.get(usedId))
    .find((used) => used !== undefined && inputDependsOn(used.id, inputId, inputs));
}

export function referencedInputIds(formula: Formula) {
  return formula.flatMap(({ term }) => (term.kind === "input" ? [term.inputId] : []));
}

export function inputsUsedBy(formulas: readonly Formula[], inputs: InputsById) {
  const used: Input[] = [];
  const visit = (id: InputId) => {
    const input = inputs.get(id);
    if (input === undefined || used.includes(input)) {
      return;
    }
    used.push(input);
    if (input.definition.kind === "computed") {
      for (const usedId of referencedInputIds(input.definition.formula)) {
        visit(usedId);
      }
    }
  };
  for (const id of formulas.flatMap((formula) => referencedInputIds(formula))) {
    visit(id);
  }
  return used;
}

export function inputUsers({
  inputId,
  inputs,
  lines,
}: {
  inputId: InputId;
  inputs: InputsById;
  lines: readonly BudgetLine[];
}) {
  const directlyUses = (formula: Formula) => referencedInputIds(formula).includes(inputId);
  const usesTransitively = (formula: Formula) =>
    referencedInputIds(formula).some((id) => inputDependsOn(id, inputId, inputs));
  return {
    inputs: [...inputs.values()].filter(
      (input) => input.definition.kind === "computed" && directlyUses(input.definition.formula),
    ),
    categoryIds: new Set(
      lines.filter((line) => usesTransitively(line.formula)).map((line) => line.categoryId),
    ),
  };
}

export function isInputInUse(inputId: InputId, inputs: InputsById, lines: readonly BudgetLine[]) {
  const users = inputUsers({ inputId, inputs, lines });
  return users.inputs.length > 0 || users.categoryIds.size > 0;
}

const THOUSANDS_WITH_DOTS = /^-?\d{1,3}(?:\.\d{3})+$/u;

export function parseDecimalText(text: string) {
  const trimmed = text.trim().replaceAll(" ", "");
  const normalized = trimmed.includes(",")
    ? trimmed.replaceAll(".", "").replace(",", ".")
    : THOUSANDS_WITH_DOTS.test(trimmed)
      ? trimmed.replaceAll(".", "")
      : trimmed;
  if (normalized === "" || Number.isNaN(Number(normalized))) {
    return;
  }
  return MagnitudeSchema.safeParse(Number(normalized)).data;
}

const CONSTANT_TEXT = /^(-?[\d.,\s]*\d)\s*(.*)$/u;

export function parseFactorText(
  text: string,
  inputs: readonly Input[],
): { kind: "factor"; factor: Factor } | { kind: "problem"; problem: string } {
  const trimmed = text.trim();
  const input = inputs.find((candidate) => candidate.name.toLowerCase() === trimmed.toLowerCase());
  if (input !== undefined) {
    return {
      kind: "factor",
      factor: { operation: "multiply", term: { kind: "input", inputId: input.id } },
    };
  }
  const constant = CONSTANT_TEXT.exec(trimmed);
  const value = constant === null ? undefined : parseDecimalText(constant[1] ?? "");
  if (constant !== null && value !== undefined) {
    return {
      kind: "factor",
      factor: {
        operation: "multiply",
        term: { kind: "constant", value, unit: UnitTextSchema.parse(constant[2] ?? "") },
      },
    };
  }
  return {
    kind: "problem",
    problem: trimmed === "" ? "Type an input's name or a number." : `No input named ${trimmed}.`,
  };
}
