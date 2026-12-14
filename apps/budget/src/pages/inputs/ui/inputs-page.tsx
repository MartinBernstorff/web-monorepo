import { Button, HotkeyButton, showActionToast } from "@web-monorepo/ui-lib";
import { Fragment, use } from "react";

import {
  InputNameSchema,
  ScenarioChangeDots,
  UnitTextSchema,
  addInput,
  circularReference,
  deleteInput,
  formatFormula,
  inputChangesOf,
  inputNameProblem,
  inputUsers,
  inputsById,
  inputsWithScenarios,
  parseDecimalText,
  renameInput,
  restoreScenarioInput,
  scenariosChangingInput,
  scenariosUsingInput,
  setInputFormula,
  setInputValue,
  setScenarioInput,
  useBudgetCollections,
  useBudgetLines,
  useCategories,
  useInputs,
  useScenarios,
} from "../../../entities/budget/index.ts";
import type {
  ActiveScenarios,
  BudgetLine,
  CategoryId,
  Formula,
  Input,
  InputId,
  InputsById,
  ScenarioId,
} from "../../../entities/budget/index.ts";
import {
  CommitField,
  FormulaField,
  OpenInputContext,
  formatMagnitude,
} from "../../../features/formula-editor/index.ts";
import { ScenarioBar, resolveScenarioView } from "../../../widgets/scenario-bar/index.ts";
import type { ScenarioView } from "../../../widgets/scenario-bar/index.ts";

const NEW_INPUT_HOTKEY = "N";
const NEW_COMPUTED_INPUT_HOTKEY = "C";

function definitionText(definition: Input["definition"], byId: InputsById) {
  return definition.kind === "entered"
    ? `${formatMagnitude(definition.value)} ${definition.unit}`.trim()
    : formatFormula(definition.formula, byId);
}

export function InputsPage({
  focusedInputId,
  scenarioView,
  onScenarioViewChange,
  onOpenCategory,
  onOpenScenario,
}: {
  focusedInputId?: InputId | undefined;
  scenarioView: ScenarioView;
  onScenarioViewChange: (view: ScenarioView) => void;
  onOpenCategory: (categoryId: CategoryId) => void;
  onOpenScenario: (scenarioId: ScenarioId) => void;
}) {
  const allScenarios = useScenarios();
  const scenarios = resolveScenarioView(scenarioView, allScenarios);
  const collections = useBudgetCollections();
  const inputs = useInputs();
  const lines = useBudgetLines();
  const shownInputs = inputsWithScenarios(inputs, scenarios.active);
  const byId = inputsById(shownInputs);
  const { target } = scenarios;
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Inputs</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Named numbers that derived budgets are computed from. Changing one changes every budget
            that uses it. Units cancel like algebra; kr and time units (day, week, month, quarter,
            year) are the only ones the app knows.
          </p>
        </div>
        <div className="flex gap-2">
          <HotkeyButton
            hotkey={NEW_INPUT_HOTKEY}
            variant="outline"
            onClick={() => {
              addInput({ collections, kind: "entered" });
            }}
          >
            New input
          </HotkeyButton>
          <HotkeyButton
            hotkey={NEW_COMPUTED_INPUT_HOTKEY}
            variant="outline"
            onClick={() => {
              addInput({ collections, kind: "computed" });
            }}
          >
            New computed input
          </HotkeyButton>
        </div>
      </header>
      <ScenarioBar
        scenarios={allScenarios}
        resolved={scenarios}
        onViewChange={onScenarioViewChange}
      />
      {target === undefined ? undefined : (
        <p className="text-sm text-muted-foreground">
          Showing values in {scenarios.active.map((scenario) => scenario.name).join(" + ")}. Changes
          to values go to {target.name}; the real inputs stay as they are.
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border bg-background p-3">
        <table className="w-full border-collapse text-sm tabular-nums">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="px-1 py-1.5 font-medium">Name</th>
              <th className="px-1 py-1.5 font-medium">Value</th>
              <th className="px-1 py-1.5 font-medium">Used by</th>
              <th className="px-1 py-1.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {inputs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-1 py-3 text-muted-foreground">
                  No inputs yet.
                </td>
              </tr>
            ) : (
              inputs.map((input, index) => (
                <InputRow
                  key={input.id}
                  input={input}
                  shown={shownInputs[index] ?? input}
                  inputs={inputs}
                  shownInputs={shownInputs}
                  byId={byId}
                  scenarios={scenarios}
                  onOpenScenario={onOpenScenario}
                  lines={lines}
                  isFocused={input.id === focusedInputId}
                  onOpenCategory={onOpenCategory}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function InputRow({
  input,
  shown,
  inputs,
  shownInputs,
  byId,
  lines,
  scenarios,
  isFocused,
  onOpenCategory,
  onOpenScenario,
}: {
  input: Input;
  shown: Input;
  inputs: readonly Input[];
  shownInputs: readonly Input[];
  byId: InputsById;
  lines: readonly BudgetLine[];
  scenarios: ActiveScenarios;
  isFocused: boolean;
  onOpenCategory: (categoryId: CategoryId) => void;
  onOpenScenario: (scenarioId: ScenarioId) => void;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const users = inputUsers({ inputId: input.id, inputs: byId, lines });
  const usingScenarios = scenariosUsingInput({
    inputId: input.id,
    inputs,
    scenarios: useScenarios(),
  });
  const openInput = use(OpenInputContext);
  const { target } = scenarios;
  const isChangedInTarget = target !== undefined && inputChangesOf(target)[input.id] !== undefined;
  const setDefinition = (definition: Input["definition"]) => {
    if (target === undefined) {
      if (definition.kind === "entered") {
        setInputValue({ collections, input, value: definition.value, unit: definition.unit });
      } else {
        setInputFormula({ collections, input, formula: definition.formula });
      }
    } else {
      setScenarioInput({ collections, scenario: target, input, definition });
    }
  };
  const usedBy = [
    ...categories
      .filter((category) => users.categoryIds.has(category.id))
      .map((category) => ({
        key: category.id,
        name: category.name,
        title: `Open ${category.name} on Budget`,
        open: () => {
          onOpenCategory(category.id);
        },
      })),
    ...users.inputs.map((user) => ({
      key: user.id,
      name: user.name,
      title: `Go to ${user.name}`,
      open: () => {
        openInput?.(user.id);
      },
    })),
    ...usingScenarios.map((scenario) => ({
      key: scenario.id,
      name: `${scenario.name} (scenario)`,
      title: `Open ${scenario.name} on Budget`,
      open: () => {
        onOpenScenario(scenario.id);
      },
    })),
  ];
  const { definition } = shown;
  return (
    <tr
      ref={
        isFocused
          ? (row) => {
              row?.scrollIntoView({ block: "center" });
            }
          : undefined
      }
      aria-current={isFocused ? "true" : undefined}
      className="border-b border-border/50 align-top aria-[current]:bg-info/8"
    >
      <td className="px-1 py-2">
        <CommitField
          className="w-56 font-medium"
          aria-label={`Name of ${input.name}`}
          value={input.name}
          onCommit={(text) => {
            const problem = inputNameProblem(inputs, text, input);
            const name = InputNameSchema.safeParse(text).data;
            if (problem !== undefined || name === undefined) {
              showActionToast({ title: problem ?? "Enter a name." });
              return;
            }
            renameInput({ collections, input, name });
          }}
        />
        <span className="px-2 text-xs text-muted-foreground">{definition.kind}</span>
        <ScenarioChangeDots scenarios={scenariosChangingInput(input.id, scenarios.active)} />
      </td>
      <td className="px-1 py-2">
        {definition.kind === "entered" ? (
          <div className="flex items-center gap-2">
            <CommitField
              className="w-28 text-right"
              inputMode="decimal"
              aria-label={`Value of ${input.name}`}
              value={formatMagnitude(definition.value)}
              onCommit={(text) => {
                const value = parseDecimalText(text);
                if (value === undefined) {
                  showActionToast({ title: `${text} isn't a number.` });
                  return;
                }
                setDefinition({ kind: "entered", value, unit: definition.unit });
              }}
            />
            <CommitField
              className="w-28 font-mono text-xs"
              aria-label={`Unit of ${input.name}`}
              placeholder="no unit"
              value={definition.unit}
              onCommit={(text) => {
                setDefinition({
                  kind: "entered",
                  value: definition.value,
                  unit: UnitTextSchema.parse(text),
                });
              }}
            />
          </div>
        ) : (
          <ComputedValue
            input={input}
            formula={definition.formula}
            inputs={shownInputs}
            byId={byId}
            onCommit={(formula) => {
              setDefinition({ kind: "computed", formula });
            }}
          />
        )}
        {isChangedInTarget ? (
          <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            Real: {definitionText(input.definition, inputsById(inputs))}
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                restoreScenarioInput({ collections, scenario: target, input });
              }}
            >
              Restore
            </Button>
          </div>
        ) : undefined}
      </td>
      <td className="px-1 py-2 text-xs text-muted-foreground">
        {usedBy.length === 0
          ? "Unused"
          : usedBy.map((user, index) => (
              <Fragment key={user.key}>
                {index === 0 ? "" : ", "}
                <button
                  type="button"
                  title={user.title}
                  className="cursor-pointer underline-offset-2 hover:text-foreground hover:underline"
                  onClick={user.open}
                >
                  {user.name}
                </button>
              </Fragment>
            ))}
      </td>
      <td className="px-1 py-2 text-right">
        <Button
          size="xs"
          variant="destructive-outline"
          aria-label={`Delete ${input.name}`}
          disabled={usedBy.length > 0}
          title={
            usedBy.length > 0 ? "In use. Remove it from its lines and inputs first." : undefined
          }
          onClick={() => {
            deleteInput({ collections, input });
          }}
        >
          Delete
        </Button>
      </td>
    </tr>
  );
}

function ComputedValue({
  input,
  formula,
  inputs,
  byId,
  onCommit,
}: {
  input: Input;
  formula: Formula;
  inputs: readonly Input[];
  byId: InputsById;
  onCommit: (formula: Formula) => void;
}) {
  return (
    <FormulaField
      label={input.name}
      formula={formula}
      inputs={inputs}
      pickable={inputs.filter((candidate) => candidate.id !== input.id)}
      mustBeKrPerTime={false}
      problemFor={(next) => {
        const circular = circularReference(input.id, next, byId);
        return circular === undefined
          ? undefined
          : `${circular.name} is computed from ${input.name}, so it can't be used here.`;
      }}
      onCommit={onCommit}
    />
  );
}
