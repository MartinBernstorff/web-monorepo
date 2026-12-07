import { z } from "zod";

import { SheetTitleSchema } from "../../../shared/api/index.ts";
import type { SheetRow, SheetTitle } from "../../../shared/api/index.ts";
import { AccountSchema, CategorySchema, JointTransferSchema } from "../model/schemas.ts";
import type { Account, Category, JointTransfer } from "../model/schemas.ts";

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
  ],
  toCells: (row) => [
    row.id,
    row.name,
    row.parent,
    row.type,
    row.horizon,
    row.budgets.martin,
    row.budgets.vibeke,
    row.budgets.joint,
    row.sheetOrder,
  ],
  fromCells: (cells) =>
    CategorySchema.parse({
      id: text(cells, 0),
      name: text(cells, 1),
      parent: text(cells, 2),
      type: text(cells, 3),
      horizon: text(cells, 4),
      budgets: {
        martin: number(cells, 5),
        vibeke: number(cells, 6),
        joint: number(cells, 7),
      },
      sheetOrder: number(cells, 8),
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

export const APP_TABLES = [accountsTable, categoriesTable, jointTransfersTable];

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
  let skipped = 0;
  for (const cells of rows.slice(1)) {
    if (isBlankRow(cells)) {
      continue;
    }
    const key = text(cells, 0);
    if (keys.has(key)) {
      skipped += 1;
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
      skipped += 1;
    }
  }
  return { rows: parsed, keys, skipped };
}
