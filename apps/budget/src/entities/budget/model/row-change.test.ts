import { expect, test } from "vitest";

import { invertRowChanges, recategorizeChanges } from "./row-change.ts";
import { CategoryIdSchema, TransactionIdSchema } from "./schemas.ts";

const groceries = CategoryIdSchema.parse("groceries");
const takeaway = CategoryIdSchema.parse("takeaway");
const netto = TransactionIdSchema.parse("netto");
const wolt = TransactionIdSchema.parse("wolt");
const rema = TransactionIdSchema.parse("rema");

const transactions = [
  { id: netto, categoryId: null },
  { id: wolt, categoryId: takeaway },
  { id: rema, categoryId: groceries },
];

function applyChanges(
  rows: typeof transactions,
  changes: ReturnType<typeof recategorizeChanges>,
): typeof transactions {
  return rows.map((row) => {
    const change = changes.find((candidate) => candidate.key === row.id);
    return change === undefined ? row : { ...row, ...change.after };
  });
}

test("recategorizing changes only rows not already in the target category", () => {
  expect(recategorizeChanges(transactions, groceries)).toStrictEqual([
    { key: netto, before: { categoryId: null }, after: { categoryId: groceries } },
    { key: wolt, before: { categoryId: takeaway }, after: { categoryId: groceries } },
  ]);
});

test("applying a change then its inverse restores every row", () => {
  const changes = recategorizeChanges(transactions, groceries);
  const applied = applyChanges(transactions, changes);
  expect(applied.map((row) => row.categoryId)).toStrictEqual([groceries, groceries, groceries]);
  expect(applyChanges(applied, invertRowChanges(changes))).toStrictEqual(transactions);
});

test("moving rows to uncategorized is undoable too", () => {
  const changes = recategorizeChanges(transactions, null);
  const applied = applyChanges(transactions, changes);
  expect(applied.map((row) => row.categoryId)).toStrictEqual([null, null, null]);
  expect(applyChanges(applied, invertRowChanges(changes))).toStrictEqual(transactions);
});
