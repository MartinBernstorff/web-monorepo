import {
  accountOwnerMap,
  actualFor,
  badness,
  budgetFor,
  groupByParent,
  isBudgetable,
  ownersInScope,
} from "../../../entities/budget/index.ts";
import type {
  Account,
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
  accounts,
  transactions,
  scope,
  today,
  typeFilter,
  varianceFilter,
  sort,
}: {
  categories: readonly Category[];
  accounts: readonly Account[];
  transactions: readonly Transaction[];
  scope: Scope;
  today: IsoDate;
  typeFilter: BudgetableType | undefined;
  varianceFilter: VarianceFilter;
  sort: BudgetSort;
}) {
  const owners = ownersInScope(scope);
  const accountOwners = accountOwnerMap(accounts);
  const rows = categories
    .filter((category) => isBudgetable(category))
    .filter((category) => typeFilter === undefined || category.type === typeFilter)
    .map((category) => {
      const actual = actualFor({ category, transactions, accountOwners, owners, today });
      const budget = budgetFor(category, owners);
      return { category, actual, budget, badness: badness(category.type, actual, budget) };
    })
    .filter(
      (row) => sort === "sheet" || row.budget !== 0 || Math.abs(row.actual) > VISIBLE_TOLERANCE,
    )
    .filter((row) => matchesVarianceFilter(row.badness, varianceFilter));

  const rowById = new Map(rows.map((row) => [row.category.id, row]));
  const groups = groupByParent(rows.map((row) => row.category)).map((group) => {
    const parent = group.parent;
    const groupRows = group.categories.flatMap((category) => rowById.get(category.id) ?? []);
    if (sort === "variance") {
      groupRows.sort((a, b) => b.badness - a.badness);
    }
    const sum = (value: (row: (typeof groupRows)[number]) => number) =>
      groupRows.reduce((total, row) => total + value(row), 0);
    return {
      parent,
      rows: groupRows,
      isIncome: groupRows.every((row) => row.category.type === "income"),
      budgetsByOwner: owners.map((owner) => ({
        owner,
        budget: sum((row) => row.category.budgets[owner]),
      })),
      budget: sum((row) => row.budget),
      actual: sum((row) => row.actual),
      badness: sum((row) => row.badness),
    };
  });
  if (sort === "variance") {
    groups.sort((a, b) => Number(b.isIncome) - Number(a.isIncome) || b.badness - a.badness);
  }

  const maxAbsDiff = Math.max(
    1,
    ...rows.map((row) => Math.abs(row.actual - row.budget)),
    ...groups.map((group) => Math.abs(group.actual - group.budget)),
  );
  return { groups, maxAbsDiff };
}

export type BudgetGroup = ReturnType<typeof buildBudgetGroups>["groups"][number];
export type BudgetRow = BudgetGroup["rows"][number];
