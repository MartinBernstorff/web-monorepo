import { runUndoable } from "@web-monorepo/ui-lib";

import {
  circularReference,
  derivedBudgetChanges,
  isDerived,
  inputsById,
  isInputInUse,
  linesOf,
  splitFromBudgets,
} from "../model/derivation.ts";
import {
  BudgetLineIdSchema,
  BudgetLineNameSchema,
  InputIdSchema,
  InputNameSchema,
  MagnitudeSchema,
  SheetOrderSchema,
  UnitTextSchema,
} from "../model/schemas.ts";
import type {
  BudgetLine,
  BudgetLineName,
  Category,
  Formula,
  Input,
  InputName,
  Magnitude,
  MartinShare,
  UnitText,
} from "../model/schemas.ts";
import type { RowEdit } from "../model/row-change.ts";
import { scenariosUsingInput } from "../model/scenario.ts";
import type { Scenario } from "../model/scenario.ts";
import type { BudgetCollections } from "./collections.ts";

type EditableCollection<Row, Key extends string, Draft extends object> = {
  insert: (rows: Row[]) => unknown;
  update: (keys: Key[], callback: (drafts: Draft[]) => void) => unknown;
  delete: (keys: Key[]) => unknown;
};

function applyRowEdits<Row extends object, Key extends string, Draft extends object>(
  collection: EditableCollection<Row, Key, Draft>,
  edits: readonly RowEdit<Row>[],
  getKey: (row: Row) => Key,
) {
  for (const { before, after } of edits) {
    if (after === undefined) {
      if (before !== undefined) {
        collection.delete([getKey(before)]);
      }
    } else if (before === undefined) {
      collection.insert([after]);
    } else {
      const changed = changedFields(before, after);
      collection.update([getKey(after)], ([draft]) => {
        for (const [field, value] of changed) {
          Reflect.set(draft ?? {}, field, value);
        }
      });
    }
  }
}

function changedFields(before: object, after: object) {
  return Object.entries(after).filter(
    ([field, value]) => JSON.stringify(value) !== JSON.stringify(Reflect.get(before, field)),
  );
}

const reversed = <Row>(edits: readonly RowEdit<Row>[]) =>
  edits.map(({ before, after }) => ({ before: after, after: before })).toReversed();

function editedRows<Row, Key extends string>(
  rows: Iterable<Row>,
  edits: readonly RowEdit<Row>[],
  getKey: (row: Row) => Key,
) {
  const byKey = new Map([...rows].map((row) => [getKey(row), row]));
  for (const { before, after } of edits) {
    if (after === undefined) {
      if (before !== undefined) {
        byKey.delete(getKey(before));
      }
    } else {
      byKey.set(getKey(after), after);
    }
  }
  return [...byKey.values()];
}

const inputKey = (input: Input) => input.id;
const lineKey = (line: BudgetLine) => line.id;
const categoryKey = (category: Category) => category.id;
const scenarioKey = (scenario: Scenario) => scenario.id;

export function runUndoableDerivationEdit({
  collections,
  message,
  inputs = [],
  lines = [],
  categories = [],
  scenarios = [],
}: {
  collections: BudgetCollections;
  message: string;
  inputs?: readonly RowEdit<Input>[];
  lines?: readonly RowEdit<BudgetLine>[];
  categories?: readonly RowEdit<Category>[];
  scenarios?: readonly RowEdit<Scenario>[];
}) {
  const nextCategories = editedRows(collections.categories.values(), categories, categoryKey);
  const budgetChanges = derivedBudgetChanges({
    categories: nextCategories,
    lines: editedRows(collections.budgetLines.values(), lines, lineKey),
    inputs: inputsById(editedRows(collections.inputs.values(), inputs, inputKey)),
  });
  const categoryEdits = [
    ...categories.map((edit) => {
      const change = budgetChanges.find(({ key }) => key === edit.after?.id);
      return change === undefined || edit.after === undefined
        ? edit
        : { ...edit, after: { ...edit.after, ...change.after } };
    }),
    ...budgetChanges.flatMap(({ key, after }) => {
      const before = collections.categories.get(key);
      return before === undefined || categories.some((edit) => edit.after?.id === key)
        ? []
        : [{ before, after: { ...before, ...after } }];
    }),
  ];
  runUndoable({
    message,
    apply: () => {
      applyRowEdits(collections.inputs, inputs, inputKey);
      applyRowEdits(collections.budgetLines, lines, lineKey);
      applyRowEdits(collections.categories, categoryEdits, categoryKey);
      applyRowEdits(collections.scenarios, scenarios, scenarioKey);
    },
    revert: () => {
      applyRowEdits(collections.scenarios, reversed(scenarios), scenarioKey);
      applyRowEdits(collections.categories, reversed(categoryEdits), categoryKey);
      applyRowEdits(collections.budgetLines, reversed(lines), lineKey);
      applyRowEdits(collections.inputs, reversed(inputs), inputKey);
    },
  });
}

export function nextFreeName(taken: readonly string[], base: string) {
  const lower = new Set(taken.map((name) => name.toLowerCase()));
  let index = 1;
  while (lower.has(`${base} ${index}`.toLowerCase())) {
    index += 1;
  }
  return `${base} ${index}`;
}

export function inputNameProblem(inputs: readonly Input[], name: string, renaming?: Input) {
  if (name.trim() === "") {
    return "Enter a name.";
  }
  const taken = inputs.find(
    (input) => input.id !== renaming?.id && input.name.toLowerCase() === name.trim().toLowerCase(),
  );
  return taken === undefined ? undefined : `${taken.name} already exists.`;
}

export function addInput({
  collections,
  kind,
}: {
  collections: BudgetCollections;
  kind: Input["definition"]["kind"];
}) {
  const existing = [...collections.inputs.values()];
  const input: Input = {
    id: InputIdSchema.parse(crypto.randomUUID()),
    name: InputNameSchema.parse(
      nextFreeName(
        existing.map(({ name }) => name),
        kind === "entered" ? "New input" : "New computed input",
      ),
    ),
    definition:
      kind === "entered"
        ? { kind, value: MagnitudeSchema.parse(0), unit: UnitTextSchema.parse("") }
        : { kind, formula: null },
  };
  runUndoableDerivationEdit({
    collections,
    message: `Added ${input.name}`,
    inputs: [{ after: input }],
  });
  return input;
}

function editInput(collections: BudgetCollections, input: Input, after: Input, message: string) {
  if (JSON.stringify(input) === JSON.stringify(after)) {
    return;
  }
  runUndoableDerivationEdit({ collections, message, inputs: [{ before: input, after }] });
}

export function renameInput({
  collections,
  input,
  name,
}: {
  collections: BudgetCollections;
  input: Input;
  name: InputName;
}) {
  editInput(collections, input, { ...input, name }, `${input.name} renamed to ${name}`);
}

export function setInputValue({
  collections,
  input,
  value,
  unit,
}: {
  collections: BudgetCollections;
  input: Input;
  value: Magnitude;
  unit: UnitText;
}) {
  editInput(
    collections,
    input,
    { ...input, definition: { kind: "entered", value, unit } },
    `${input.name} is now ${value} ${unit}`.trim(),
  );
}

export type FormulaProblem = { kind: "circular"; input: Input };

export function setInputFormula({
  collections,
  input,
  formula,
}: {
  collections: BudgetCollections;
  input: Input;
  formula: Formula;
}): FormulaProblem | undefined {
  const circular = circularReference(
    input.id,
    formula,
    inputsById([...collections.inputs.values()]),
  );
  if (circular !== undefined) {
    return { kind: "circular", input: circular };
  }
  editInput(
    collections,
    input,
    { ...input, definition: { kind: "computed", formula } },
    `${input.name} formula changed`,
  );
  return undefined;
}

export function deleteInput({
  collections,
  input,
}: {
  collections: BudgetCollections;
  input: Input;
}) {
  const inputs = [...collections.inputs.values()];
  if (
    isInputInUse(input.id, inputsById(inputs), [...collections.budgetLines.values()]) ||
    scenariosUsingInput({
      inputId: input.id,
      inputs,
      scenarios: [...collections.scenarios.values()],
    }).length > 0
  ) {
    return;
  }
  runUndoableDerivationEdit({
    collections,
    message: `Deleted ${input.name}`,
    inputs: [{ before: input }],
  });
}

export function addBudgetLine({
  collections,
  category,
}: {
  collections: BudgetCollections;
  category: Category;
}) {
  const existing = linesOf(category.id, [...collections.budgetLines.values()]);
  const line: BudgetLine = {
    id: BudgetLineIdSchema.parse(crypto.randomUUID()),
    categoryId: category.id,
    name: BudgetLineNameSchema.parse(
      nextFreeName(
        existing.map(({ name }) => name),
        "Line",
      ),
    ),
    order: SheetOrderSchema.parse(Math.max(-1, ...existing.map(({ order }) => order)) + 1),
    formula: null,
  };
  runUndoableDerivationEdit({
    collections,
    message: `${category.name} · added ${line.name}`,
    lines: [{ after: line }],
  });
  return line;
}

export function renameBudgetLine({
  collections,
  line,
  name,
}: {
  collections: BudgetCollections;
  line: BudgetLine;
  name: BudgetLineName;
}) {
  if (line.name === name) {
    return;
  }
  runUndoableDerivationEdit({
    collections,
    message: `${line.name} renamed to ${name}`,
    lines: [{ before: line, after: { ...line, name } }],
  });
}

export function setBudgetLineFormula({
  collections,
  line,
  formula,
}: {
  collections: BudgetCollections;
  line: BudgetLine;
  formula: Formula;
}) {
  runUndoableDerivationEdit({
    collections,
    message: `${line.name} changed`,
    lines: [{ before: line, after: { ...line, formula } }],
  });
}

export function deleteBudgetLine({
  collections,
  line,
}: {
  collections: BudgetCollections;
  line: BudgetLine;
}) {
  runUndoableDerivationEdit({
    collections,
    message: `Deleted ${line.name}`,
    lines: [{ before: line }],
  });
}

export function setDerivedSplit({
  collections,
  category,
  split,
}: {
  collections: BudgetCollections;
  category: Category;
  split: MartinShare;
}) {
  if (category.derivedSplit === split) {
    return;
  }
  runUndoableDerivationEdit({
    collections,
    message: `${category.name} · Martin pays ${Math.round(split * 100)} %`,
    categories: [{ before: category, after: { ...category, derivedSplit: split } }],
  });
}

export function makeCategoryDerived({
  collections,
  category,
}: {
  collections: BudgetCollections;
  category: Category;
}) {
  if (isDerived(category)) {
    return;
  }
  const total = category.budgets.martin + category.budgets.vibeke;
  const leftoverLines = linesOf(category.id, [...collections.budgetLines.values()]);
  runUndoableDerivationEdit({
    collections,
    message: `${category.name} is now derived`,
    categories: [
      {
        before: category,
        after: { ...category, derivedSplit: splitFromBudgets(category.budgets) },
      },
    ],
    lines: [
      ...leftoverLines.map((line) => ({ before: line })),
      {
        after: {
          id: BudgetLineIdSchema.parse(crypto.randomUUID()),
          categoryId: category.id,
          name: BudgetLineNameSchema.parse("Budget"),
          order: SheetOrderSchema.parse(0),
          formula: {
            kind: "constant",
            value: MagnitudeSchema.parse(total),
            unit: UnitTextSchema.parse("kr/month"),
          },
        },
      },
    ],
  });
}

export function makeCategoryPlain({
  collections,
  category,
}: {
  collections: BudgetCollections;
  category: Category;
}) {
  if (!isDerived(category)) {
    return;
  }
  runUndoableDerivationEdit({
    collections,
    message: `${category.name} is now plain`,
    categories: [{ before: category, after: { ...category, derivedSplit: null } }],
    lines: linesOf(category.id, [...collections.budgetLines.values()]).map((line) => ({
      before: line,
    })),
  });
}

export function deleteCategoriesWithLines({
  collections,
  categories,
  message,
}: {
  collections: BudgetCollections;
  categories: readonly Category[];
  message: string;
}) {
  const ids = new Set(categories.map(({ id }) => id));
  runUndoableDerivationEdit({
    collections,
    message,
    categories: categories.map((category) => ({ before: category })),
    lines: [...collections.budgetLines.values()]
      .filter((line) => ids.has(line.categoryId))
      .map((line) => ({ before: line })),
  });
}
