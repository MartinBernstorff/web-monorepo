import {
  actualFor,
  badness,
  budgetFor,
  groupByParent,
  isBudgetable,
  scopeWeights,
} from "../../../entities/budget/index.ts";
import type {
  BudgetableType,
  Category,
  IsoDate,
  Scope,
  Transaction,
} from "../../../entities/budget/index.ts";

export const VARIANCE_FILTERS = ["all", "over", "under"] as const;
export type VarianceFilter = (typeof VARIANCE_FILTERS)[number];

export const BUDGET_SORTS = ["variance", "sheet"] as const;
export type BudgetSort = (typeof BUDGET_SORTS)[number];

const VISIBLE_TOLERANCE = 0.5;

function matchesVarianceFilter(rowBadness: number, filter: VarianceFilter) {
  if (filter === "over") {
    return rowBadness > VISIBLE_TOLERANCE;
  }
  if (filter === "under") {
    return rowBadness < -VISIBLE_TOLERANCE;
  }
  return true;
}

export function buildBudgetGroups({
  categories,
  transactions,
  scope,
  today,
  typeFilter,
  varianceFilter,
  sort,
  showArchived,
}: {
  categories: readonly Category[];
  transactions: readonly Transaction[];
  scope: Scope;
  today: IsoDate;
  typeFilter: BudgetableType | undefined;
  varianceFilter: VarianceFilter;
  sort: BudgetSort;
  showArchived: boolean;
}) {
  const weights = scopeWeights(scope);
  const rows = categories
    .filter((category) => isBudgetable(category) && (showArchived || !category.archived))
    .filter((category) => typeFilter === undefined || category.type === typeFilter)
    .map((category) => {
      const actual = actualFor({ category, transactions, weights, today });
      const budget = budgetFor(category, scope);
      return { category, actual, budget, badness: badness(category.type, actual, budget) };
    })
    .filter(
      (row) =>
        sort === "sheet" ||
        row.category.archived ||
        row.budget !== 0 ||
        Math.abs(row.actual) > VISIBLE_TOLERANCE,
    )
    .filter((row) => matchesVarianceFilter(row.badness, varianceFilter));

  const rowById = new Map(rows.map((row) => [row.category.id, row]));
  const groups = groupByParent(rows.map((row) => row.category)).map((group) => {
    const parent = group.parent;
    const groupRows = group.categories.flatMap((category) => rowById.get(category.id) ?? []);
    if (sort === "variance") {
      groupRows.sort((a, b) => b.badness - a.badness);
    }
    return {
      parent,
      rows: groupRows,
      isIncome: groupRows.every((row) => row.category.type === "income"),
      badness: groupRows.reduce((total, row) => total + row.badness, 0),
    };
  });
  if (sort === "variance") {
    groups.sort((a, b) => Number(b.isIncome) - Number(a.isIncome) || b.badness - a.badness);
  }
  return groups;
}

export type BudgetGroup = ReturnType<typeof buildBudgetGroups>[number];
export type BudgetRow = BudgetGroup["rows"][number];
