import {
  actualFor,
  badness,
  budgetFor,
  isBudgetable,
  scopeWeights,
} from "../../../entities/budget/index.ts";
import type {
  Category,
  IsoDate,
  Scope,
  SearchQuery,
  Transaction,
} from "../../../entities/budget/index.ts";

export function buildBudgetRows({
  categories,
  transactions,
  scope,
  today,
  showArchived,
}: {
  categories: readonly Category[];
  transactions: readonly Transaction[];
  scope: Scope;
  today: IsoDate;
  showArchived: boolean;
}) {
  const weights = scopeWeights(scope);
  return categories
    .filter((category) => isBudgetable(category))
    .filter((category) => showArchived || !category.archived)
    .map((category) => {
      const actual = actualFor({ category, transactions, weights, today });
      const budget = budgetFor(category, scope);
      return { category, actual, budget, badness: badness(category.type, actual, budget) };
    });
}

export type BudgetRow = ReturnType<typeof buildBudgetRows>[number];

export function budgetRowMatchesSearch({ category }: BudgetRow, query: SearchQuery) {
  const needle = query.trim().toLocaleLowerCase("da-DK");
  return [category.name, category.parent].some((haystack) =>
    haystack.toLocaleLowerCase("da-DK").includes(needle),
  );
}
