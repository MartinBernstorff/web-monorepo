import type { RowChange } from "./row-change.ts";
import { DkkSchema, MagnitudeSchema, MartinShareSchema } from "./schemas.ts";
import type {
  BudgetLine,
  Category,
  CategoryId,
  Expression,
  Formula,
  FormulaOperator,
  Input,
  InputId,
  MartinShare,
} from "./schemas.ts";
import { formatUnit, inMonths, krPerMonth, multiplyUnits, parseUnit, sameUnit } from "./units.ts";
import type { Quantity, Unit } from "./units.ts";

export type InputsById = ReadonlyMap<InputId, Input>;

export function inputsById(inputs: readonly Input[]): InputsById {
  return new Map(inputs.map((input) => [input.id, input]));
}

export type Evaluation =
  | { kind: "ok"; quantity: Quantity }
  | { kind: "empty" }
  | { kind: "missing-input" }
  | { kind: "circular"; input: Input }
  | { kind: "not-a-number" }
  | { kind: "unit-mismatch"; operator: "add" | "subtract"; left: Unit; right: Unit };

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

function combine(
  operator: FormulaOperator,
  left: Quantity,
  right: Quantity,
): Exclude<Evaluation, { kind: "empty" | "missing-input" | "circular" }> {
  if (operator === "add" || operator === "subtract") {
    const sign = operator === "add" ? 1 : -1;
    if (sameUnit(left.unit, right.unit)) {
      return {
        kind: "ok",
        quantity: { value: left.value + sign * right.value, unit: left.unit },
      };
    }
    const leftInMonths = inMonths(left);
    const rightInMonths = inMonths(right);
    return sameUnit(leftInMonths.unit, rightInMonths.unit)
      ? {
          kind: "ok",
          quantity: {
            value: leftInMonths.value + sign * rightInMonths.value,
            unit: leftInMonths.unit,
          },
        }
      : { kind: "unit-mismatch", operator, left: left.unit, right: right.unit };
  }
  const power = operator === "divide" ? -1 : 1;
  const value = power === 1 ? left.value * right.value : left.value / right.value;
  return Number.isFinite(value)
    ? { kind: "ok", quantity: { value, unit: multiplyUnits(left.unit, right.unit, power) } }
    : { kind: "not-a-number" };
}

function evaluateExpression(
  expression: Expression,
  inputs: InputsById,
  visiting: ReadonlySet<InputId>,
): Evaluation {
  switch (expression.kind) {
    case "constant":
      return {
        kind: "ok",
        quantity: { value: expression.value, unit: parseUnit(expression.unit) },
      };
    case "input": {
      const input = inputs.get(expression.inputId);
      return input === undefined
        ? { kind: "missing-input" }
        : evaluateInputVisiting(input, inputs, visiting);
    }
    case "negate": {
      const operand = evaluateExpression(expression.operand, inputs, visiting);
      return operand.kind === "ok"
        ? { kind: "ok", quantity: { ...operand.quantity, value: -operand.quantity.value } }
        : operand;
    }
    case "binary": {
      const left = evaluateExpression(expression.left, inputs, visiting);
      if (left.kind !== "ok") {
        return left;
      }
      const right = evaluateExpression(expression.right, inputs, visiting);
      if (right.kind !== "ok") {
        return right;
      }
      return combine(expression.operator, left.quantity, right.quantity);
    }
  }
}

function evaluateFormulaVisiting(
  formula: Formula,
  inputs: InputsById,
  visiting: ReadonlySet<InputId>,
): Evaluation {
  return formula === null ? { kind: "empty" } : evaluateExpression(formula, inputs, visiting);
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

function describeUnit(unit: Unit) {
  const text = formatUnit(unit);
  return text === "" ? "a number without a unit" : text;
}

export function evaluationProblem(evaluation: Exclude<Evaluation, { kind: "ok" }>) {
  switch (evaluation.kind) {
    case "empty":
      return "The formula is empty.";
    case "missing-input":
      return "Uses an input that no longer exists.";
    case "circular":
      return `${evaluation.input.name} is computed from itself.`;
    case "not-a-number":
      return "Divides by zero.";
    case "unit-mismatch":
      return evaluation.operator === "add"
        ? `Can't add ${describeUnit(evaluation.right)} to ${describeUnit(evaluation.left)}.`
        : `Can't subtract ${describeUnit(evaluation.right)} from ${describeUnit(evaluation.left)}.`;
  }
}

export function quantityAmount(quantity: Quantity): LineAmount {
  const monthly = krPerMonth(quantity);
  return monthly === undefined
    ? {
        kind: "invalid",
        quantity,
        problem: `Gives ${describeUnit(quantity.unit)}, needs kr per time, like kr/month or kr/year.`,
      }
    : { kind: "valid", quantity, monthly };
}

export function budgetLineAmount(formula: Formula, inputs: InputsById): LineAmount {
  const evaluation = evaluateFormula(formula, inputs);
  return evaluation.kind === "ok"
    ? quantityAmount(evaluation.quantity)
    : { kind: "invalid", problem: evaluationProblem(evaluation) };
}

export function derivedSplitOf(category: Category): MartinShare | undefined {
  return typeof category.derivedSplit === "number" ? category.derivedSplit : undefined;
}

export function isDerived(category: Category) {
  return derivedSplitOf(category) !== undefined;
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
    const split = derivedSplitOf(category);
    if (split === undefined) {
      return [];
    }
    const budgets = derivedBudgets({
      split,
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

function expressionInputIds(expression: Expression): InputId[] {
  switch (expression.kind) {
    case "input":
      return [expression.inputId];
    case "constant":
      return [];
    case "negate":
      return expressionInputIds(expression.operand);
    case "binary":
      return [...expressionInputIds(expression.left), ...expressionInputIds(expression.right)];
  }
}

export function referencedInputIds(formula: Formula) {
  return formula === null ? [] : expressionInputIds(formula);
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

const DECIMAL_TEXT_FORMAT = new Intl.NumberFormat("da-DK", { maximumFractionDigits: 10 });

export function formatDecimalText(value: number) {
  return DECIMAL_TEXT_FORMAT.format(value);
}
