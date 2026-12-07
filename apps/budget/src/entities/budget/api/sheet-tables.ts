import { z } from "zod";

import { SheetTitleSchema } from "../../../shared/api/index.ts";
import type { SheetRow, SheetTitle } from "../../../shared/api/index.ts";
import {
  AccountSchema,
  CategorySchema,
  JointTransferSchema,
  TransactionSchema,
} from "../model/schemas.ts";
import type { Account, Category, JointTransfer, Transaction } from "../model/schemas.ts";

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
const number = (cells: readonly string[], index: number) => {
  const value = text(cells, index);
  return value === "" ? Number.NaN : Number(value);
};

export const transactionsTable: SheetTable<Transaction, Transaction["id"]> = {
  title: SheetTitleSchema.parse("App: Transactions"),
  headers: [
    "id",
    "date",
    "description",
    "amount",
    "categoryId",
    "accountId",
    "counterpartAccountId",
  ],
  toCells: (row) => [
    row.id,
    row.date,
    row.description,
    row.amount,
    row.categoryId ?? "",
    row.accountId,
    row.counterpartAccountId ?? "",
  ],
  fromCells: (cells) =>
    TransactionSchema.parse({
      id: text(cells, 0),
      date: text(cells, 1),
      description: text(cells, 2),
      amount: number(cells, 3),
      categoryId: nullableText(cells, 4),
      accountId: text(cells, 5),
      counterpartAccountId: nullableText(cells, 6),
    }),
  getKey: (row) => row.id,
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

export const APP_TABLES = [transactionsTable, accountsTable, categoriesTable, jointTransfersTable];

export function parseTableRows<Row, Key extends string>(
  table: SheetTable<Row, Key>,
  rows: readonly (readonly string[])[],
) {
  const parsed: Row[] = [];
  let skipped = 0;
  for (const cells of rows.slice(1)) {
    if (cells.every((cell) => cell.trim() === "")) {
      continue;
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
  return { rows: parsed, skipped };
}
