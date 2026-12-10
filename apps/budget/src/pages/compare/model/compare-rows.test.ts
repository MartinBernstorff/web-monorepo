import { expect, test } from "vitest";

import {
  CategorySchema,
  IsoDateSchema,
  TransactionSchema,
} from "../../../entities/budget/index.ts";
import { buildCompareRows, isEqualRow } from "./compare-rows.ts";

const today = IsoDateSchema.parse("2026-12-10");

const categories = [
  { id: "rent", name: "Husleje", type: "fixed", budgets: { martin: 500, vibeke: 500 } },
  { id: "takeaway", name: "Take-away", type: "variable", budgets: { martin: 700, vibeke: 100 } },
  { id: "hair", name: "Frisør", type: "variable", budgets: { martin: 0, vibeke: 300 } },
  { id: "salary", name: "Løn", type: "income", budgets: { martin: 30000, vibeke: 20000 } },
  { id: "unused", name: "Ubrugt", type: "variable", budgets: { martin: 0, vibeke: 0 } },
].map((category, sheetOrder) =>
  CategorySchema.parse({ ...category, parent: "Group", horizon: "1m", sheetOrder }),
);

const transactions = [
  { id: "t1", categoryId: "rent", amount: 1000, shares: { joint: 1000 } },
  { id: "t2", categoryId: "takeaway", amount: 200, shares: { martin: 200 } },
  { id: "t3", categoryId: "hair", amount: 900, shares: { vibeke: 900 } },
].map((transaction) =>
  TransactionSchema.parse({
    ...transaction,
    date: "2026-12-01",
    description: "Shop",
    accountId: "account",
    counterpartAccountId: null,
  }),
);

test("each person carries half of joint spending, and rows sort by the chosen measure's difference", () => {
  const byBudget = buildCompareRows({ categories, transactions, today, measure: "budget" });
  expect(byBudget.map((row) => [row.category.name, row.diff])).toEqual([
    ["Take-away", 600],
    ["Husleje", 0],
    ["Frisør", -300],
  ]);
  expect(byBudget[1]?.martin).toEqual({ budget: 500, actual: 500 });
  expect(byBudget[1]?.vibeke).toEqual({ budget: 500, actual: 500 });

  const byActual = buildCompareRows({ categories, transactions, today, measure: "actual" });
  expect(byActual.map((row) => [row.category.name, row.diff])).toEqual([
    ["Take-away", 200],
    ["Husleje", 0],
    ["Frisør", -900],
  ]);
  expect(byActual.filter((row) => isEqualRow(row)).map((row) => row.category.name)).toEqual([
    "Husleje",
  ]);
});
