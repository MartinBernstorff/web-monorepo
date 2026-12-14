import { use } from "react";

import { evaluationProblem } from "../../../entities/budget/index.ts";
import type { Evaluation, FormulaStep } from "../../../entities/budget/index.ts";
import { formatQuantity } from "./format.ts";
import { OpenInputContext } from "./open-input.ts";

function describe(evaluation: Evaluation | undefined) {
  if (evaluation === undefined) {
    return;
  }
  return evaluation.kind === "ok"
    ? formatQuantity(evaluation.quantity)
    : evaluationProblem(evaluation);
}

function Operand({ text, step }: { text: string; step: FormulaStep }) {
  const openInput = use(OpenInputContext);
  const { inputId } = step;
  if (!text.startsWith("{")) {
    return <span className="rounded-sm bg-muted px-1.5 font-mono">{text}</span>;
  }
  const name = text.slice(1, -1);
  if (openInput === undefined || inputId === undefined) {
    return <span className="rounded-sm bg-info/12 px-1.5 text-info-foreground">{name}</span>;
  }
  return (
    <button
      type="button"
      title={`Open ${name} under Inputs`}
      className="cursor-pointer rounded-sm bg-info/12 px-1.5 text-info-foreground hover:underline"
      onClick={() => {
        openInput(inputId);
      }}
    >
      {name}
    </button>
  );
}

export function InlineSteps({ text, steps }: { text: string; steps: readonly FormulaStep[] }) {
  const last = steps.at(-1);
  const usesInput = steps.some((step) => text[step.start] === "{");
  if (steps.length < 2 || last === undefined || !usesInput) {
    return;
  }
  const parts = steps.flatMap((step) => [
    step.operators,
    step.value?.kind === "ok"
      ? formatQuantity(step.value.quantity)
      : text.slice(step.start, step.end),
  ]);
  const closing = text.slice(last.end).replaceAll(/[^)]/gu, "");
  return (
    <span className="min-w-0 truncate font-mono">
      {[...parts, closing].filter((part) => part !== "").join(" ")}
    </span>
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
                <Operand text={text.slice(step.start, step.end)} step={step} />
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
