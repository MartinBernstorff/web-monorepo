import { Button, HotkeyButton, formatDkk, showActionToast } from "@web-monorepo/ui-lib";
import { useState } from "react";

import {
  derivedSplitOf,
  BudgetLineNameSchema,
  MartinShareSchema,
  NO_ACTIVE_SCENARIOS,
  ScenarioChangeDots,
  UnitTextSchema,
  addBudgetLine,
  addScenarioLine,
  budgetLineAmount,
  deleteBudgetLine,
  deleteScenarioLine,
  evaluateInput,
  formatFormula,
  inputUsers,
  inputsById,
  inputsWithScenarios,
  invalidLineCount,
  inputsUsedBy,
  linesOf,
  parseDecimalText,
  renameBudgetLine,
  renameScenarioLine,
  scenarioLines,
  scenariosChangingInput,
  setBudgetLineFormula,
  setDerivedSplit,
  setInputValue,
  setScenarioDerivedSplit,
  setScenarioInput,
  setScenarioLineFormula,
  useBudgetCollections,
  useBudgetLines,
  useCategories,
  useInputs,
} from "../../../entities/budget/index.ts";
import type {
  ActiveScenarios,
  BudgetCollections,
  BudgetLine,
  BudgetLineName,
  Category,
  Formula,
  Input,
  InputsById,
  MartinShare,
  Scenario,
} from "../../../entities/budget/index.ts";
import {
  CommitField,
  FormulaField,
  formatMagnitude,
  formatQuantity,
} from "../../../features/formula-editor/index.ts";

const ADD_LINE_HOTKEY = "N";

function computedValue(input: Input, byId: InputsById) {
  const evaluation = evaluateInput(input, byId);
  return evaluation.kind === "ok" ? formatQuantity(evaluation.quantity) : "?";
}

function lineActions(collections: BudgetCollections, category: Category, owner?: Scenario) {
  if (owner === undefined) {
    return {
      add: () => addBudgetLine({ collections, category }),
      rename: (line: BudgetLine, name: BudgetLineName) => {
        renameBudgetLine({ collections, line, name });
      },
      setFormula: (line: BudgetLine, formula: Formula) => {
        setBudgetLineFormula({ collections, line, formula });
      },
      remove: (line: BudgetLine) => {
        deleteBudgetLine({ collections, line });
      },
      setSplit: (split: MartinShare) => {
        setDerivedSplit({ collections, category, split });
      },
    };
  }
  const scenario = owner;
  return {
    add: () => addScenarioLine({ collections, scenario, categoryId: category.id }),
    rename: (line: BudgetLine, name: BudgetLineName) => {
      renameScenarioLine({ collections, scenario, line, name });
    },
    setFormula: (line: BudgetLine, formula: Formula) => {
      setScenarioLineFormula({ collections, scenario, line, formula });
    },
    remove: (line: BudgetLine) => {
      deleteScenarioLine({ collections, scenario, line });
    },
    setSplit: (split: MartinShare) => {
      setScenarioDerivedSplit({ collections, scenario, categoryId: category.id, split });
    },
  };
}

type LineActions = ReturnType<typeof lineActions>;

export function DerivedBudgetSection({
  category,
  scenarios = NO_ACTIVE_SCENARIOS,
  owner,
}: {
  category: Category;
  scenarios?: ActiveScenarios | undefined;
  owner?: Scenario | undefined;
}) {
  const collections = useBudgetCollections();
  const inputs = inputsWithScenarios(useInputs(), scenarios.active);
  const allLines = [...useBudgetLines(), ...scenarioLines(scenarios.active)];
  const byId = inputsById(inputs);
  const lines = linesOf(category.id, allLines);
  const actions = lineActions(collections, category, owner);
  const { target } = scenarios;
  const invalidCount = invalidLineCount(category.id, allLines, byId);
  const martinPercent = Math.round((derivedSplitOf(category) ?? 0.5) * 100);
  const [addedLineId, setAddedLineId] = useState<BudgetLine["id"]>();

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
              actions.setSplit(split);
            }}
          />
          % · Vibeke pays {100 - martinPercent} %
        </div>
      </div>
      {target === undefined ? undefined : (
        <p className="text-xs text-muted-foreground">
          Input values you change here only change them in {target.name}.
          {owner === undefined ? " Lines and the split are the real ones." : ""}
        </p>
      )}
      {invalidCount === 0 ? undefined : (
        <p className="rounded-lg border border-warning/30 bg-warning/8 px-2.5 py-1.5 text-xs text-warning-foreground">
          {invalidCount === 1 ? "1 line doesn't" : `${invalidCount} lines don't`} come out in kr per
          time and count as 0. Fix the units on the line or its inputs.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {lines.map((line) => (
          <BudgetLineItem
            key={line.id}
            line={line}
            inputs={inputs}
            byId={byId}
            actions={actions}
            isJustAdded={line.id === addedLineId}
          />
        ))}
      </ul>
      <div>
        <HotkeyButton
          hotkey={ADD_LINE_HOTKEY}
          size="sm"
          variant="outline"
          onClick={() => {
            setAddedLineId(actions.add().id);
          }}
        >
          Add line
        </HotkeyButton>
      </div>
      <UsedInputs
        category={category}
        lines={lines}
        byId={byId}
        allLines={allLines}
        scenarios={scenarios}
      />
    </section>
  );
}

function focusAndSelect(field: HTMLInputElement | null) {
  field?.focus();
  field?.select();
}

function BudgetLineItem({
  line,
  inputs,
  byId,
  actions,
  isJustAdded,
}: {
  line: BudgetLine;
  inputs: readonly Input[];
  byId: InputsById;
  actions: LineActions;
  isJustAdded: boolean;
}) {
  const amount = budgetLineAmount(line.formula, byId);
  return (
    <li className="flex items-start gap-2 border-b border-border/50 pb-2">
      <CommitField
        size="default"
        className="w-48 shrink-0 font-medium"
        aria-label={`Name of ${line.name}`}
        value={line.name}
        ref={isJustAdded ? focusAndSelect : undefined}
        onCommit={(text) => {
          const name = BudgetLineNameSchema.safeParse(text).data;
          if (name !== undefined) {
            actions.rename(line, name);
          }
        }}
      />
      <div className="min-w-0 flex-1">
        <FormulaField
          label={line.name}
          formula={line.formula}
          inputs={inputs}
          mustBeKrPerTime
          compact
          onCommit={(formula) => {
            actions.setFormula(line, formula);
          }}
        />
      </div>
      <span className="w-28 shrink-0 pt-2 text-right text-sm font-medium whitespace-nowrap tabular-nums">
        {amount.kind === "valid" ? formatDkk(amount.monthly) : formatDkk(0)}
        <span className="font-normal text-muted-foreground"> / mth</span>
      </span>
      <Button
        size="xs"
        variant="destructive-outline"
        className="mt-1.5"
        aria-label={`Delete ${line.name}`}
        onClick={() => {
          actions.remove(line);
        }}
      >
        Delete
      </Button>
    </li>
  );
}

function UsedInputs({
  category,
  lines,
  allLines,
  byId,
  scenarios,
}: {
  category: Category;
  lines: readonly BudgetLine[];
  allLines: readonly BudgetLine[];
  byId: InputsById;
  scenarios: ActiveScenarios;
}) {
  const collections = useBudgetCollections();
  const categories = [
    ...useCategories(),
    ...scenarios.active.flatMap((scenario) => scenario.categories),
  ];
  const { target } = scenarios;
  const setValue = (input: Input, value: Extract<Input["definition"], { kind: "entered" }>) => {
    if (target === undefined) {
      setInputValue({ collections, input, value: value.value, unit: value.unit });
    } else {
      setScenarioInput({ collections, scenario: target, input, definition: value });
    }
  };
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
              <td className="px-1 py-1.5">
                {input.name}
                <ScenarioChangeDots
                  scenarios={scenariosChangingInput(input.id, scenarios.active)}
                />
              </td>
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
                        setValue(input, { kind: "entered", value, unit: definition.unit });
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
                        setValue(input, {
                          kind: "entered",
                          value: definition.value,
                          unit: UnitTextSchema.parse(text),
                        });
                      }}
                    />
                  </td>
                </>
              ) : (
                <td className="px-1 py-1.5 text-xs text-muted-foreground" colSpan={2}>
                  {computedValue(input, byId)} = {formatFormula(definition.formula, byId)}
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
