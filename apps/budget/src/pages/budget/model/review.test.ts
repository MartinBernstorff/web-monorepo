import { expect, test } from "vitest";

import {
  CategorySchema,
  NO_JOINT_TRANSFERS,
  TransactionIdSchema,
  CategoryIdSchema,
} from "../../../entities/budget/index.ts";
import type { Category } from "../../../entities/budget/index.ts";
import { reviewOrder, reviewSummary, startReview } from "./review.ts";

function category(id: string, martin: number, archived = false) {
  return CategorySchema.parse({
    id,
    name: id,
    parent: "Mad",
    type: "variable",
    horizon: "1m",
    budgets: { martin, vibeke: 0 },
    sheetOrder: 0,
    archived,
  });
}

function transactionId(value: string) {
  return TransactionIdSchema.parse(value);
}

function row(cat: Category, actual: number) {
  return { category: cat, actual, budget: cat.budgets.martin };
}

test("reviewOrder ranks by absolute deviation, under- and overspending alike, and skips archived", () => {
  expect(
    reviewOrder([
      row(category("over", 1000), 1200),
      row(category("under", 1000), 500),
      row(category("on", 1000), 1000),
      row(category("archived", 1000, true), 9000),
    ]),
  ).toEqual(["under", "over", "on"]);
});

test("reviewSummary reports transactions categorized and budgets changed since the review started", () => {
  const groceries = CategoryIdSchema.parse("groceries");
  const start = startReview({
    categories: [category("groceries", 1000), category("takeaway", 500)],
    transactions: [
      { id: transactionId("t1"), categoryId: null },
      { id: transactionId("t2"), categoryId: null },
      { id: transactionId("t3"), categoryId: groceries },
    ],
  });
  const summary = reviewSummary({
    start,
    categories: [category("groceries", 1200), category("takeaway", 500), category("new", 100)],
    transactions: [
      { id: transactionId("t1"), categoryId: groceries },
      { id: transactionId("t2"), categoryId: null },
      { id: transactionId("t3"), categoryId: groceries },
      { id: transactionId("t4"), categoryId: null },
    ],
    scope: "all",
    jointTransfers: NO_JOINT_TRANSFERS,
  });
  expect(summary.categorized).toBe(1);
  expect(summary.stillUncategorized).toBe(2);
  expect(
    summary.budgetChanges.map(({ category: changed, from, to }) => [changed.id, from, to]),
  ).toEqual([
    ["groceries", 1000, 1200],
    ["new", 0, 100],
  ]);
  expect(summary.plannedAfter.consumption - summary.plannedBefore.consumption).toBe(300);
});
