import { describe, expect, test } from "vitest";

import {
  AccountSchema,
  CategoryIdSchema,
  IsoDateSchema,
  TransactionSchema,
} from "../../../entities/budget/index.ts";
import type { CategoryType } from "../../../entities/budget/index.ts";
import { balanceAt, netWorthHistory, totalsAt } from "./net-worth.ts";

const today = IsoDateSchema.parse("2026-12-07");
const monthAgo = IsoDateSchema.parse("2026-11-07");

const categoryTypes = new Map<ReturnType<typeof CategoryIdSchema.parse>, CategoryType>([
  [CategoryIdSchema.parse("savings"), "saving"],
  [CategoryIdSchema.parse("mortgage"), "debt"],
  [CategoryIdSchema.parse("groceries"), "variable"],
]);

const accounts = [
  { id: "lon", owner: "martin", kind: "liquid", balance: 10_000 },
  { id: "depot", owner: "martin", kind: "asset", balance: 100_000, savingsFromAccountId: "lon" },
  { id: "home", owner: "joint", kind: "asset", balance: 3_000_000 },
  {
    id: "loan",
    owner: "joint",
    kind: "debt",
    balance: -2_000_000,
    paydownCategoryId: "mortgage",
  },
  { id: "faelles", owner: "joint", kind: "liquid", balance: 5_000 },
  { id: "vlon", owner: "vibeke", kind: "liquid", balance: 2_000 },
].map((account) => AccountSchema.parse({ ...account, name: account.id }));

const transactions = [
  ["2026-12-01", 4_000, "savings", "lon"],
  ["2026-11-20", 1_500, "groceries", "lon"],
  ["2026-11-01", 9_999, "savings", "lon"],
  ["2026-12-02", 6_000, "mortgage", "faelles"],
  ["2026-11-25", 300, null, "faelles"],
].map(([date, amount, categoryId, accountId], index) =>
  TransactionSchema.parse({
    id: `t${index}`,
    date,
    description: "x",
    amount,
    categoryId,
    accountId,
    counterpartAccountId: null,
  }),
);

function balanceOf(id: string, date = monthAgo) {
  const account = accounts.find((candidate) => candidate.id === id);
  if (account === undefined) {
    throw new Error(`No account ${id}`);
  }
  return balanceAt({ account, transactions, categoryTypes, date, today });
}

describe("balance at a past date", () => {
  test.each([
    ["liquid adds back every row on the account since then", "lon", 10_000 + 4_000 + 1_500],
    ["asset subtracts savings paid in from its source account since then", "depot", 96_000],
    ["asset without a source stays at its current balance", "home", 3_000_000],
    ["debt subtracts paydown since then", "loan", -2_006_000],
    ["uncategorized rows still move a liquid balance", "faelles", 5_000 + 6_000 + 300],
  ])("%s", (_, id, expected) => {
    expect(balanceOf(id)).toBe(expected);
  });

  test("today is the current balance", () => {
    expect(accounts.map((account) => balanceOf(account.id, today))).toEqual(
      accounts.map((account) => account.balance),
    );
  });
});

describe("totals per scope", () => {
  test.each([
    ["martin", 15_000, 1_115_000],
    ["vibeke", 7_000, 1_007_000],
    ["all", 17_000, 1_117_000],
  ] as const)("%s", (scope, liquidity, netWorth) => {
    expect(totalsAt({ accounts, scope, transactions, categoryTypes, date: today, today })).toEqual({
      liquidity,
      netWorth,
    });
  });
});

test("net worth history ends today and steps back through month ends", () => {
  const history = netWorthHistory({ accounts, scope: "all", transactions, categoryTypes, today });

  expect(history).toHaveLength(24);
  expect(history.slice(-3).map(({ date, isToday }) => [date, isToday])).toEqual([
    ["2026-10-31", false],
    ["2026-11-30", false],
    ["2026-12-07", true],
  ]);
  expect(history[0]?.date).toBe("2025-01-31");
});
