import { Button, HotkeyButton, formatDkk, showActionToast } from "@web-monorepo/ui-lib";

import {
  BudgetLineNameSchema,
  MartinShareSchema,
  UnitTextSchema,
  addBudgetLine,
  budgetLineAmount,
  deleteBudgetLine,
  evaluateInput,
  inputUsers,
  inputsById,
  invalidLineCount,
  inputsUsedBy,
  linesOf,
  parseDecimalText,
  renameBudgetLine,
  setBudgetLineFormula,
  setDerivedSplit,
  setInputValue,
  useBudgetCollections,
  useBudgetLines,
  useCategories,
  useInputs,
} from "../../../entities/budget/index.ts";
import type {
  BudgetLine,
  Category,
  Formula,
  Input,
  InputsById,
} from "../../../entities/budget/index.ts";
import {
  CommitField,
  FormulaEditor,
  FormulaWorking,
  formatMagnitude,
  formatQuantity,
} from "../../../features/formula-editor/index.ts";

const ADD_LINE_HOTKEY = "N";

function computedValue(input: Input, byId: InputsById) {
  const evaluation = evaluateInput(input, byId);
  return evaluation.kind === "ok" ? formatQuantity(evaluation.quantity) : "?";
}

function formulaNames(formula: Formula, byId: InputsById) {
  return formula
    .map(({ operation, term }, index) => {
      const symbol = index === 0 ? "" : operation === "divide" ? " ÷ " : " × ";
      const name =
        term.kind === "input"
          ? (byId.get(term.inputId)?.name ?? "?")
          : `${formatMagnitude(term.value)} ${term.unit}`.trim();
      return `${symbol}${name}`;
    })
    .join("");
}

export function DerivedBudgetSection({ category }: { category: Category }) {
  const collections = useBudgetCollections();
  const inputs = useInputs();
  const allLines = useBudgetLines();
  const byId = inputsById(inputs);
  const lines = linesOf(category.id, allLines);
  const invalidCount = invalidLineCount(category.id, allLines, byId);
  const martinPercent = Math.round((category.derivedSplit ?? 0.5) * 100);

  return (
    <section aria-label="Budget lines" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">
          Budget lines{" "}
          <span className="font-normal text-muted-foreground">
            · the budget is their sum, read-only above
          </span>
        </h2>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          Martin pays
          <CommitField
            className="w-16"
            inputMode="numeric"
            aria-label="Martin's share of the budget in percent"
            value={String(martinPercent)}
            onCommit={(text) => {
              const percent = parseDecimalText(text);
              const split = MartinShareSchema.safeParse(
                percent === undefined ? undefined : percent / 100,
              ).data;
              if (split === undefined) {
                showActionToast({ title: "Enter a share from 0 to 100 %." });
                return;
              }
              setDerivedSplit({ collections, category, split });
            }}
          />
          % · Vibeke pays {100 - martinPercent} %
        </div>
      </div>
      {invalidCount === 0 ? undefined : (
        <p className="rounded-lg border border-warning/30 bg-warning/8 px-2.5 py-1.5 text-xs text-warning-foreground">
          {invalidCount === 1 ? "1 line doesn't" : `${invalidCount} lines don't`} come out in kr per
          time and count as 0. Fix the units on the line or its inputs.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {lines.map((line) => (
          <BudgetLineItem key={line.id} line={line} inputs={inputs} byId={byId} />
        ))}
      </ul>
      <div>
        <HotkeyButton
          hotkey={ADD_LINE_HOTKEY}
          size="sm"
          variant="outline"
          onClick={() => {
            addBudgetLine({ collections, category });
          }}
        >
          Add line
        </HotkeyButton>
      </div>
      <UsedInputs category={category} lines={lines} byId={byId} allLines={allLines} />
    </section>
  );
}

function BudgetLineItem({
  line,
  inputs,
  byId,
}: {
  line: BudgetLine;
  inputs: readonly Input[];
  byId: InputsById;
}) {
  const collections = useBudgetCollections();
  const amount = budgetLineAmount(line.formula, byId);
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-3">
        <CommitField
          className="w-72 font-medium"
          aria-label={`Name of ${line.name}`}
          value={line.name}
          onCommit={(text) => {
            const name = BudgetLineNameSchema.safeParse(text).data;
            if (name !== undefined) {
              renameBudgetLine({ collections, line, name });
            }
          }}
        />
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium whitespace-nowrap tabular-nums">
            {amount.kind === "valid" ? formatDkk(amount.monthly) : formatDkk(0)}
            <span className="font-normal text-muted-foreground"> / mth</span>
          </span>
          <Button
            size="xs"
            variant="destructive-outline"
            aria-label={`Delete ${line.name}`}
            onClick={() => {
              deleteBudgetLine({ collections, line });
            }}
          >
            Delete
          </Button>
        </div>
      </div>
      <FormulaEditor
        label={line.name}
        formula={line.formula}
        inputs={inputs}
        onFormulaChange={(formula) => {
          setBudgetLineFormula({ collections, line, formula });
        }}
      />
      {line.formula.length === 0 ? undefined : (
        <FormulaWorking
          formula={line.formula}
          inputs={inputs}
          result={amount.quantity}
          monthly={amount.kind === "valid" ? amount.monthly : undefined}
        />
      )}
      {amount.kind === "invalid" ? (
        <p className="text-xs text-warning-foreground">{amount.problem} Counts as 0.</p>
      ) : undefined}
    </li>
  );
}

function UsedInputs({
  category,
  lines,
  allLines,
  byId,
}: {
  category: Category;
  lines: readonly BudgetLine[];
  allLines: readonly BudgetLine[];
  byId: InputsById;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const used = inputsUsedBy(
    lines.map((line) => line.formula),
    byId,
  );
  if (used.length === 0) {
    return;
  }
  return (
    <table className="w-full border-collapse text-sm tabular-nums">
      <caption className="pb-1 text-left text-xs text-muted-foreground">
        Inputs used · shared with every category that uses them · add, rename and delete them under
        Inputs
      </caption>
      <thead>
        <tr className="border-b text-left text-xs text-muted-foreground">
          <th className="px-1 py-1.5 font-medium">Input</th>
          <th className="px-1 py-1.5 text-right font-medium">Value</th>
          <th className="px-1 py-1.5 font-medium">Unit</th>
          <th className="px-1 py-1.5 font-medium">
            <span className="sr-only">Also used by</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {used.map((input) => {
          const { definition } = input;
          const { categoryIds } = inputUsers({ inputId: input.id, inputs: byId, lines: allLines });
          const others = categories.filter(
            (other) => other.id !== category.id && categoryIds.has(other.id),
          );
          return (
            <tr key={input.id} className="border-b border-border/50">
              <td className="px-1 py-1.5">{input.name}</td>
              {definition.kind === "entered" ? (
                <>
                  <td className="px-1 py-1.5 text-right">
                    <CommitField
                      className="ml-auto w-28 text-right"
                      inputMode="decimal"
                      aria-label={`Value of ${input.name}`}
                      value={formatMagnitude(definition.value)}
                      onCommit={(text) => {
                        const value = parseDecimalText(text);
                        if (value === undefined) {
                          showActionToast({ title: `${text} isn't a number.` });
                          return;
                        }
                        setInputValue({ collections, input, value, unit: definition.unit });
                      }}
                    />
                  </td>
                  <td className="px-1 py-1.5">
                    <CommitField
                      className="w-28 font-mono text-xs"
                      aria-label={`Unit of ${input.name}`}
                      placeholder="no unit"
                      value={definition.unit}
                      onCommit={(text) => {
                        setInputValue({
                          collections,
                          input,
                          value: definition.value,
                          unit: UnitTextSchema.parse(text),
                        });
                      }}
                    />
                  </td>
                </>
              ) : (
                <td className="px-1 py-1.5 text-xs text-muted-foreground" colSpan={2}>
                  {computedValue(input, byId)} = {formulaNames(definition.formula, byId)}
                </td>
              )}
              <td className="px-1 py-1.5 text-xs text-muted-foreground">
                {others.length === 0
                  ? undefined
                  : `Also used by ${others.map((other) => other.name).join(", ")}`}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
