import { Badge, Button, Input } from "@web-monorepo/ui-lib";
import { XIcon } from "lucide-react";
import { useId, useState } from "react";

import { parseFactorText } from "../../../entities/budget/index.ts";
import type { Factor, Formula, Input as BudgetInput } from "../../../entities/budget/index.ts";
import { formatMagnitude } from "./formula-working.tsx";

function termLabel(factor: Factor, inputs: readonly BudgetInput[]) {
  const { term } = factor;
  if (term.kind === "input") {
    return inputs.find((input) => input.id === term.inputId)?.name ?? "Missing input";
  }
  return term.unit === ""
    ? formatMagnitude(term.value)
    : `${formatMagnitude(term.value)} ${term.unit}`;
}

export function FormulaEditor({
  label,
  formula,
  inputs,
  onFormulaChange,
  problemFor,
}: {
  label: string;
  formula: Formula;
  inputs: readonly BudgetInput[];
  onFormulaChange: (formula: Formula) => void;
  problemFor?: (formula: Formula) => string | undefined;
}) {
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string>();
  const listId = useId();
  const replaceAt = (index: number, factor: Factor) =>
    formula.map((existing, at) => (at === index ? factor : existing));
  const removeAt = (index: number) => formula.filter((_, at) => at !== index);
  const change = (next: Formula) => {
    const nextProblem = problemFor?.(next);
    setProblem(nextProblem);
    if (nextProblem === undefined) {
      onFormulaChange(next);
    }
    return nextProblem;
  };
  return (
    <div className="flex flex-col gap-1">
      <fieldset className="flex flex-wrap items-center gap-1.5" aria-label={label}>
        {formula.map((factor, index) => {
          const name = termLabel(factor, inputs);
          const isDivide = factor.operation === "divide";
          return (
            // oxlint-disable-next-line react/no-array-index-key -- factors have no identity; a formula may repeat one
            <span key={index} className="flex items-center gap-1.5">
              {index === 0 ? undefined : (
                <Button
                  size="icon-xs"
                  variant="outline"
                  aria-label={`${isDivide ? "Divide by" : "Multiply by"} ${name}. Switch to ${isDivide ? "multiply" : "divide"}`}
                  onClick={() => {
                    change(
                      replaceAt(index, { ...factor, operation: isDivide ? "multiply" : "divide" }),
                    );
                  }}
                >
                  {isDivide ? "÷" : "×"}
                </Button>
              )}
              <Badge variant={factor.term.kind === "input" ? "info" : "secondary"} size="lg">
                {name}
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`Remove ${name}`}
                  onClick={() => {
                    change(removeAt(index));
                  }}
                >
                  <XIcon />
                </Button>
              </Badge>
            </span>
          );
        })}
        <Input
          nativeInput
          size="sm"
          className="w-64"
          autoComplete="off"
          list={listId}
          aria-label={`Add a factor to ${label}`}
          placeholder="Input name, or a number like 12 month/year"
          aria-invalid={problem === undefined ? undefined : true}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setProblem(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setDraft("");
              setProblem(undefined);
              return;
            }
            if (event.key !== "Enter") {
              return;
            }
            const parsed = parseFactorText(draft, inputs);
            if (parsed.kind === "problem") {
              setProblem(parsed.problem);
              return;
            }
            if (change([...formula, parsed.factor]) === undefined) {
              setDraft("");
            }
          }}
        />
        <datalist id={listId}>
          {inputs.map((input) => (
            <option key={input.id} value={input.name}>
              {input.name}
            </option>
          ))}
        </datalist>
      </fieldset>
      {problem === undefined ? undefined : (
        <p className="text-xs text-destructive-foreground">{problem}</p>
      )}
    </div>
  );
}
