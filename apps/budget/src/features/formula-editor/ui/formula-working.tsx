import { evaluateInput, formatUnit, inputsById } from "../../../entities/budget/index.ts";
import type { Formula, Input, Quantity } from "../../../entities/budget/index.ts";

const MAGNITUDE_FORMAT = new Intl.NumberFormat("da-DK", { maximumFractionDigits: 4 });

export function formatMagnitude(value: number) {
  return MAGNITUDE_FORMAT.format(Math.abs(value) >= 100 ? Math.round(value) : value);
}

export function formatQuantity({ value, unit }: Quantity) {
  const text = formatUnit(unit);
  return text === "" ? formatMagnitude(value) : `${formatMagnitude(value)} ${text}`;
}

export function FormulaWorking({
  formula,
  inputs,
  result,
  monthly,
}: {
  formula: Formula;
  inputs: readonly Input[];
  result: Quantity | undefined;
  monthly?: number | undefined;
}) {
  const byId = inputsById(inputs);
  const factors = formula.map(({ operation, term }, index) => {
    const symbol = index === 0 ? "" : operation === "divide" ? " ÷ " : " × ";
    if (term.kind === "constant") {
      return `${symbol}${formatMagnitude(term.value)}${term.unit === "" ? "" : ` ${term.unit}`}`;
    }
    const input = byId.get(term.inputId);
    const evaluation = input === undefined ? undefined : evaluateInput(input, byId);
    return `${symbol}${evaluation?.kind === "ok" ? formatQuantity(evaluation.quantity) : "?"}`;
  });
  return (
    <p className="text-xs text-muted-foreground tabular-nums">
      {factors.join("")}
      {result === undefined ? undefined : (
        <>
          {" = "}
          <span className="font-medium text-foreground">{formatQuantity(result)}</span>
        </>
      )}
      {monthly === undefined ? undefined : ` ≈ ${formatMagnitude(monthly)} kr/month`}
    </p>
  );
}
