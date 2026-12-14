import { z } from "zod";

import { SheetTitleSchema } from "../../../shared/api/index.ts";
import type { SheetRow, SheetTitle } from "../../../shared/api/index.ts";
import {
  AccountSchema,
  BudgetLineSchema,
  CategorySchema,
  InputSchema,
  JointTransferSchema,
  SheetRowNumberSchema,
} from "../model/schemas.ts";
import type {
  Account,
  BudgetLine,
  Category,
  Input,
  JointTransfer,
  SheetRowNumber,
} from "../model/schemas.ts";
import { ScenarioSchema, inputChangesOf } from "../model/scenario.ts";
import type { Scenario } from "../model/scenario.ts";
import { parseJson } from "../../../shared/lib/json.ts";

export type SkippedRow = {
  tab: SheetTitle;
  row: SheetRowNumber;
  reason: "unreadable" | "duplicate-key";
  cells: { column: string; value?: string }[];
};

export type SheetTable<Row, Key extends string> = {
  title: SheetTitle;
  headers: readonly string[];
  toCells: (row: Row) => SheetRow;
  fromCells: (cells: readonly string[]) => Row;
  getKey: (row: Row) => Key;
};

const text = (cells: readonly string[], index: number) => cells[index]?.trim() ?? "";
const nullableText = (cells: readonly string[], index: number) => {
  const value = text(cells, index);
  return value === "" ? null : value;
};
const SHEETS_EPOCH_MS = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;
const SERIAL_NUMBER = /^\d+(?:\.\d+)?$/u;
const DAY_MONTH_YEAR = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/u;
export function dateFromSheetCell(value: string) {
  if (SERIAL_NUMBER.test(value)) {
    return new Date(SHEETS_EPOCH_MS + Math.floor(Number(value)) * DAY_MS)
      .toISOString()
      .slice(0, 10);
  }
  const dayMonthYear = DAY_MONTH_YEAR.exec(value);
  if (dayMonthYear === null) {
    return value;
  }
  const [, day = "", month = "", year = ""] = dayMonthYear;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}
const number = (cells: readonly string[], index: number) => {
  const value = text(cells, index);
  return value === "" ? Number.NaN : Number(value);
};
const json = (cells: readonly string[], index: number): unknown => {
  try {
    return JSON.parse(text(cells, index));
  } catch {
    return undefined;
  }
};

export const accountsTable: SheetTable<Account, Account["id"]> = {
  title: SheetTitleSchema.parse("App: Accounts"),
  headers: ["id", "name", "owner", "kind", "balance", "savingsFromAccountId", "paydownCategoryId"],
  toCells: (row) => [
    row.id,
    row.name,
    row.owner,
    row.kind,
    row.balance,
    row.savingsFromAccountId ?? "",
    row.paydownCategoryId ?? "",
  ],
  fromCells: (cells) =>
    AccountSchema.parse({
      id: text(cells, 0),
      name: text(cells, 1),
      owner: text(cells, 2),
      kind: text(cells, 3),
      balance: number(cells, 4),
      savingsFromAccountId: nullableText(cells, 5),
      paydownCategoryId: nullableText(cells, 6),
    }),
  getKey: (row) => row.id,
};

function budgetsWithJointSplit({
  martin,
  vibeke,
  joint,
}: {
  martin: number;
  vibeke: number;
  joint: number;
}) {
  const martinHalf = Math.ceil(joint / 2);
  return { martin: martin + martinHalf, vibeke: vibeke + joint - martinHalf };
}

export const categoriesTable: SheetTable<Category, Category["id"]> = {
  title: SheetTitleSchema.parse("App: Categories"),
  headers: [
    "id",
    "name",
    "parent",
    "type",
    "horizon",
    "budgetMartin",
    "budgetVibeke",
    "budgetJoint",
    "sheetOrder",
    "archived",
    "lastReviewed",
    "derivedSplit",
  ],
  toCells: (row) => [
    row.id,
    row.name,
    row.parent,
    row.type,
    row.horizon,
    row.budgets.martin,
    row.budgets.vibeke,
    "",
    row.sheetOrder,
    row.archived ? "TRUE" : "",
    row.lastReviewed ?? "",
    row.derivedSplit ?? "",
  ],
  fromCells: (cells) =>
    CategorySchema.parse({
      id: text(cells, 0),
      name: text(cells, 1),
      parent: text(cells, 2),
      type: text(cells, 3),
      horizon: text(cells, 4),
      budgets: budgetsWithJointSplit({
        martin: number(cells, 5),
        vibeke: number(cells, 6),
        joint: text(cells, 7) === "" ? 0 : number(cells, 7),
      }),
      sheetOrder: number(cells, 8),
      archived: text(cells, 9).toLowerCase() === "true",
      lastReviewed: text(cells, 10) === "" ? undefined : dateFromSheetCell(text(cells, 10)),
      derivedSplit: text(cells, 11) === "" ? null : number(cells, 11),
    }),
  getKey: (row) => row.id,
};

export const jointTransfersTable: SheetTable<JointTransfer, JointTransfer["owner"]> = {
  title: SheetTitleSchema.parse("App: Joint transfers"),
  headers: ["owner", "monthlyAmount"],
  toCells: (row) => [row.owner, row.monthlyAmount],
  fromCells: (cells) =>
    JointTransferSchema.parse({ owner: text(cells, 0), monthlyAmount: number(cells, 1) }),
  getKey: (row) => row.owner,
};

export const inputsTable: SheetTable<Input, Input["id"]> = {
  title: SheetTitleSchema.parse("App: Inputs"),
  headers: ["id", "name", "value", "unit", "formula"],
  toCells: ({ id, name, definition }) =>
    definition.kind === "entered"
      ? [id, name, definition.value, definition.unit, ""]
      : [id, name, "", "", JSON.stringify(definition.formula)],
  fromCells: (cells) =>
    InputSchema.parse({
      id: text(cells, 0),
      name: text(cells, 1),
      definition:
        text(cells, 4) === ""
          ? { kind: "entered", value: number(cells, 2), unit: text(cells, 3) }
          : { kind: "computed", formula: json(cells, 4) },
    }),
  getKey: (row) => row.id,
};

export const scenariosTable: SheetTable<Scenario, Scenario["id"]> = {
  title: SheetTitleSchema.parse("App: Scenarios"),
  headers: ["id", "name", "color", "overrides", "categories", "inputs"],
  toCells: (row) => [
    row.id,
    row.name,
    row.color,
    JSON.stringify(row.overrides),
    JSON.stringify(row.categories),
    JSON.stringify(inputChangesOf(row)),
  ],
  fromCells: (cells) =>
    ScenarioSchema.parse({
      id: text(cells, 0),
      name: text(cells, 1),
      color: text(cells, 2),
      overrides: parseJson(text(cells, 3) || "{}"),
      categories: parseJson(text(cells, 4) || "[]"),
      inputs: parseJson(text(cells, 5) || "{}"),
    }),
  getKey: (row) => row.id,
};

export const budgetLinesTable: SheetTable<BudgetLine, BudgetLine["id"]> = {
  title: SheetTitleSchema.parse("App: Budget lines"),
  headers: ["id", "categoryId", "name", "order", "formula"],
  toCells: (row) => [row.id, row.categoryId, row.name, row.order, JSON.stringify(row.formula)],
  fromCells: (cells) =>
    BudgetLineSchema.parse({
      id: text(cells, 0),
      categoryId: text(cells, 1),
      name: text(cells, 2),
      order: number(cells, 3),
      formula: json(cells, 4),
    }),
  getKey: (row) => row.id,
};

export const APP_TABLES = [
  accountsTable,
  categoriesTable,
  jointTransfersTable,
  inputsTable,
  budgetLinesTable,
  scenariosTable,
];

const isBlankRow = (cells: readonly string[]) => cells.every((cell) => cell.trim() === "");

export function hasDataRows(rows: readonly (readonly string[])[]) {
  return rows.slice(1).some((cells) => !isBlankRow(cells));
}

export function parseTableRows<Row, Key extends string>(
  table: SheetTable<Row, Key>,
  rows: readonly (readonly string[])[],
) {
  const parsed: Row[] = [];
  const keys = new Set<string>();
  const skipped: SkippedRow[] = [];
  for (const [index, cells] of rows.slice(1).entries()) {
    if (isBlankRow(cells)) {
      continue;
    }
    const at = { tab: table.title, row: SheetRowNumberSchema.parse(index + 2) };
    const key = text(cells, 0);
    if (keys.has(key)) {
      skipped.push({
        ...at,
        reason: "duplicate-key",
        cells: [{ column: table.headers[0] ?? "", value: key }],
      });
      continue;
    }
    if (key !== "") {
      keys.add(key);
    }
    try {
      parsed.push(table.fromCells(cells));
    } catch (error) {
      if (!(error instanceof z.ZodError)) {
        throw error;
      }
      skipped.push({
        ...at,
        reason: "unreadable",
        cells: error.issues.map(({ path }) => {
          const column = table.headers.indexOf(String(path[0]));
          return column === -1
            ? { column: path.join(".") }
            : { column: String(path[0]), value: text(cells, column) };
        }),
      });
    }
  }
  return { rows: parsed, keys, skipped };
}
