import {
  actualFor,
  badness,
  budgetFor,
  isBudgetable,
  scopeWeights,
} from "../../../entities/budget/index.ts";
import type {
  CombinedCategory,
  IsoDate,
  Scope,
  SearchQuery,
  Transaction,
} from "../../../entities/budget/index.ts";

export function buildBudgetRows({
  combined,
  transactions,
  scope,
  today,
  showArchived,
}: {
  combined: readonly CombinedCategory[];
  transactions: readonly Transaction[];
  scope: Scope;
  today: IsoDate;
  showArchived: boolean;
}) {
  const weights = scopeWeights(scope);
  return combined.flatMap((row) => {
    const { category } = row;
    if (!isBudgetable(category) || (!showArchived && category.archived)) {
      return [];
    }
    const actual = actualFor({ category, transactions, weights, today });
    const budget = budgetFor(category, scope);
    const real = row.realBudgets === undefined ? 0 : budgetFor({ budgets: row.realBudgets }, scope);
    return [
      {
        category,
        combined: row,
        actual,
        budget,
        badness: badness(category.type, actual, budget),
        real,
        changeBadness: badness(category.type, budget, real),
      },
    ];
  });
}

export type BudgetRow = ReturnType<typeof buildBudgetRows>[number];

export function budgetRowMatchesSearch({ category }: BudgetRow, query: SearchQuery) {
  const needle = query.trim().toLocaleLowerCase("da-DK");
  return [category.name, category.parent].some((haystack) =>
    haystack.toLocaleLowerCase("da-DK").includes(needle),
  );
}
