import { expect, test } from "vitest";

import {
  AccountSchema,
  CategoryIdSchema,
  IsoDateSchema,
  TransactionSchema,
  accountOwnerMap,
} from "../../../entities/budget/index.ts";
import { monthlyHistory, roundBudget } from "./history.ts";

test.each([
  [0, 0],
  [3, 0],
  [-4, 0],
  [144, 140],
  [195, 200],
  [-156, -160],
  [2924, 2900],
  [2925, 2950],
  [12_480, 12_500],
])("roundBudget(%d) is %d: tens below kr 200, fifties above", (input, expected) => {
  expect(roundBudget(input)).toBe(expected);
});

const accountOwners = accountOwnerMap(
  [
    { id: "lon", owner: "martin" },
    { id: "faelles", owner: "joint" },
  ].map((account) =>
    AccountSchema.parse({ ...account, name: account.id, kind: "liquid", balance: 0 }),
  ),
);

function transaction(date: string, amount: number, categoryId: string, accountId = "lon") {
  return TransactionSchema.parse({
    id: `${date}-${amount}-${accountId}`,
    date,
    description: "x",
    amount,
    categoryId,
    accountId,
    counterpartAccountId: null,
  });
}

const groceries = { id: CategoryIdSchema.parse("groceries"), type: "variable" as const };
const today = IsoDateSchema.parse("2026-12-07");

test("monthlyHistory buckets by calendar month, oldest first, ending in the partial current month", () => {
  const history = monthlyHistory({
    category: groceries,
    transactions: [
      transaction("2026-12-01", 100, "groceries"),
      transaction("2026-11-30", 200, "groceries"),
      transaction("2026-11-01", 50, "groceries"),
      transaction("2026-10-31", 400, "groceries"),
      transaction("2026-01-15", 70, "groceries"),
      transaction("2025-12-31", 999, "groceries"),
      transaction("2026-11-10", 1000, "takeaway"),
      transaction("2026-11-10", 1000, "groceries", "faelles"),
    ],
    accountOwners,
    owners: ["martin"],
    today,
    months: 12,
  });

  expect(history.map((month) => [month.start, month.amount, month.isPartial])).toEqual([
    ["2026-01-01", 70, false],
    ["2026-02-01", 0, false],
    ["2026-03-01", 0, false],
    ["2026-04-01", 0, false],
    ["2026-05-01", 0, false],
    ["2026-06-01", 0, false],
    ["2026-07-01", 0, false],
    ["2026-08-01", 0, false],
    ["2026-09-01", 0, false],
    ["2026-10-01", 400, false],
    ["2026-11-01", 250, false],
    ["2026-12-01", 100, true],
  ]);
});

test("monthlyHistory reports income as positive amounts received", () => {
  const history = monthlyHistory({
    category: { id: CategoryIdSchema.parse("salary"), type: "income" },
    transactions: [transaction("2026-11-25", -30_000, "salary")],
    accountOwners,
    owners: ["martin"],
    today,
    months: 2,
  });

  expect(history.map((month) => month.amount)).toEqual([30_000, 0]);
});
