import { evaluationProblem } from "../../../entities/budget/index.ts";
import type { Evaluation, FormulaStep } from "../../../entities/budget/index.ts";
import { formatQuantity } from "./format.ts";

function describe(evaluation: Evaluation | undefined) {
  if (evaluation === undefined) {
    return;
  }
  return evaluation.kind === "ok"
    ? formatQuantity(evaluation.quantity)
    : evaluationProblem(evaluation);
}

function Operand({ text }: { text: string }) {
  return text.startsWith("{") ? (
    <span className="rounded-sm bg-info/12 px-1.5 text-info-foreground">{text.slice(1, -1)}</span>
  ) : (
    <span className="rounded-sm bg-muted px-1.5 font-mono">{text}</span>
  );
}

export function FormulaSteps({
  text,
  steps,
  caret,
}: {
  text: string;
  steps: readonly FormulaStep[];
  caret: number | null;
}) {
  if (steps.length < 2) {
    return;
  }
  return (
    <table className="w-full border-collapse text-xs tabular-nums">
      <tbody>
        {steps.map((step, index) => {
          const isActive = caret !== null && caret >= step.start && caret <= step.end;
          const running = describe(step.running);
          return (
            <tr key={step.start} className={isActive ? "bg-muted/60" : undefined}>
              <td className="w-10 px-1 py-0.5 text-center font-mono whitespace-nowrap text-muted-foreground">
                {step.operators}
              </td>
              <td className="px-1 py-0.5">
                <Operand text={text.slice(step.start, step.end)} />
              </td>
              <td className="px-1 py-0.5 font-mono text-muted-foreground">
                {describe(step.value)}
              </td>
              <td
                className={`px-1 py-0.5 text-right font-mono whitespace-nowrap ${step.running?.kind === "ok" || step.running === undefined ? "" : "text-warning-foreground"}`}
              >
                {running === undefined
                  ? ""
                  : `${step.isInsideGroup ? "( … ) " : ""}${index === 0 ? "" : "= "}${running}`}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
