import { Button, HotkeyButton, showActionToast } from "@web-monorepo/ui-lib";
import { Fragment, use } from "react";

import {
  InputNameSchema,
  UnitTextSchema,
  addInput,
  circularReference,
  deleteInput,
  inputNameProblem,
  inputUsers,
  inputsById,
  parseDecimalText,
  renameInput,
  setInputFormula,
  setInputValue,
  useBudgetCollections,
  useBudgetLines,
  useCategories,
  useInputs,
} from "../../../entities/budget/index.ts";
import type {
  BudgetLine,
  CategoryId,
  Formula,
  Input,
  InputId,
  InputsById,
} from "../../../entities/budget/index.ts";
import {
  CommitField,
  FormulaField,
  OpenInputContext,
  formatMagnitude,
} from "../../../features/formula-editor/index.ts";

const NEW_INPUT_HOTKEY = "N";
const NEW_COMPUTED_INPUT_HOTKEY = "Shift+N";

export function InputsPage({
  focusedInputId,
  onOpenCategory,
}: {
  focusedInputId?: InputId | undefined;
  onOpenCategory: (categoryId: CategoryId) => void;
}) {
  const collections = useBudgetCollections();
  const inputs = useInputs();
  const lines = useBudgetLines();
  const byId = inputsById(inputs);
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
              inputs.map((input) => (
                <InputRow
                  key={input.id}
                  input={input}
                  inputs={inputs}
                  byId={byId}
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
  inputs,
  byId,
  lines,
  isFocused,
  onOpenCategory,
}: {
  input: Input;
  inputs: readonly Input[];
  byId: InputsById;
  lines: readonly BudgetLine[];
  isFocused: boolean;
  onOpenCategory: (categoryId: CategoryId) => void;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const users = inputUsers({ inputId: input.id, inputs: byId, lines });
  const openInput = use(OpenInputContext);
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
  ];
  const { definition } = input;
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
                setInputValue({ collections, input, value, unit: definition.unit });
              }}
            />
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
          </div>
        ) : (
          <ComputedValue input={input} formula={definition.formula} inputs={inputs} byId={byId} />
        )}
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
}: {
  input: Input;
  formula: Formula;
  inputs: readonly Input[];
  byId: InputsById;
}) {
  const collections = useBudgetCollections();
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
      onCommit={(next) => {
        setInputFormula({ collections, input, formula: next });
      }}
    />
  );
}
