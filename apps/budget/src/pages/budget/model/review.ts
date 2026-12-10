import { z } from "zod";

import { CategoryIdSchema, budgetFlows, budgetFor } from "../../../entities/budget/index.ts";
import type {
  Category,
  CategoryId,
  JointTransfers,
  Scope,
  Transaction,
  TransactionId,
} from "../../../entities/budget/index.ts";
import type { BudgetRow } from "./budget-rows.ts";

export const ReviewStepSchema = z.enum(["inbox", "categories", "summary"]);
export type ReviewStep = z.infer<typeof ReviewStepSchema>;

export const ReviewViewSchema = z.object({
  step: ReviewStepSchema.optional(),
  category: CategoryIdSchema.optional(),
});
export type ReviewView = z.infer<typeof ReviewViewSchema>;

export function deviation(row: Pick<BudgetRow, "actual" | "budget">) {
  return Math.abs(row.actual - row.budget);
}

export function reviewOrder(
  rows: readonly {
    category: Pick<Category, "id" | "archived">;
    actual: number;
    budget: number;
  }[],
): CategoryId[] {
  return rows
    .filter((row) => !row.category.archived)
    .toSorted((a, b) => deviation(b) - deviation(a))
    .map((row) => row.category.id);
}

export type ReviewStart = {
  categories: readonly Category[];
  uncategorized: ReadonlySet<TransactionId>;
};

export function startReview({
  categories,
  transactions,
}: {
  categories: readonly Category[];
  transactions: readonly Pick<Transaction, "id" | "categoryId">[];
}): ReviewStart {
  return {
    categories,
    uncategorized: new Set(
      transactions
        .filter((transaction) => transaction.categoryId === null)
        .map((transaction) => transaction.id),
    ),
  };
}

export function reviewSummary({
  start,
  categories,
  transactions,
  scope,
  jointTransfers,
}: {
  start: ReviewStart;
  categories: readonly Category[];
  transactions: readonly Pick<Transaction, "id" | "categoryId">[];
  scope: Scope;
  jointTransfers: JointTransfers;
}) {
  const before = new Map(start.categories.map((category) => [category.id, category]));
  const budgetChanges = categories.flatMap((category) => {
    const previous = before.get(category.id);
    const from = previous === undefined ? 0 : budgetFor(previous, scope);
    const to = budgetFor(category, scope);
    return from === to ? [] : [{ category, from, to }];
  });
  return {
    categorized: transactions.filter(
      (transaction) => start.uncategorized.has(transaction.id) && transaction.categoryId !== null,
    ).length,
    stillUncategorized: transactions.filter((transaction) => transaction.categoryId === null)
      .length,
    budgetChanges,
    plannedBefore: budgetFlows({ categories: start.categories, scope, jointTransfers }),
    plannedAfter: budgetFlows({ categories, scope, jointTransfers }),
  };
}
