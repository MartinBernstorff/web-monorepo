import type { Category, CategoryType, Horizon, ParentGroup } from "./schemas.ts";

export const HORIZONS = {
  "1w": { label: "Weekly", months: 12 / 52, days: 7 },
  "1m": { label: "Monthly", months: 1, days: 30 },
  "3m": { label: "Quarterly", months: 3, days: 91 },
  "6m": { label: "Half-yearly", months: 6, days: 182 },
  "1y": { label: "Yearly", months: 12, days: 365 },
  "2y": { label: "Bi-yearly", months: 24, days: 730 },
} as const satisfies Record<Horizon, { label: string; months: number; days: number }>;

export const CATEGORY_TYPE_LABELS = {
  income: "Income",
  fixed: "Fixed consumption",
  variable: "Variable consumption",
  saving: "Savings",
  debt: "Debt paydown",
  transfer: "Transfer",
} as const satisfies Record<CategoryType, string>;

export function bySheetOrder(a: Category, b: Category) {
  return a.sheetOrder - b.sheetOrder;
}

export function groupByParent(categories: readonly Category[]) {
  const groups = new Map<ParentGroup, Category[]>();
  for (const category of categories.toSorted(bySheetOrder)) {
    const group = groups.get(category.parent);
    if (group === undefined) {
      groups.set(category.parent, [category]);
    } else {
      group.push(category);
    }
  }
  return [...groups].map(([parent, members]) => ({ parent, categories: members }));
}
