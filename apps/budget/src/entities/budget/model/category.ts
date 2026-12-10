import { ParentGroupSchema } from "./schemas.ts";
import type {
  Account,
  Category,
  CategoryId,
  CategoryType,
  Horizon,
  ParentGroup,
  Transaction,
} from "./schemas.ts";

export const HORIZONS = {
  "1w": { label: "Weekly", months: 12 / 52, days: 7 },
  "1m": { label: "Monthly", months: 1, days: 30 },
  "3m": { label: "Quarterly", months: 3, days: 91 },
  "6m": { label: "Half-yearly", months: 6, days: 182 },
  "1y": { label: "Yearly", months: 12, days: 365 },
  "2y": { label: "Bi-yearly", months: 24, days: 730 },
  "5y": { label: "Every 5 years", months: 60, days: 1826 },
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

const comparableName = (name: string) => name.trim().toLowerCase();

export function categoryNameProblem(
  categories: readonly Pick<Category, "id" | "name">[],
  name: string,
  renamingId?: CategoryId,
) {
  if (name.trim() === "") {
    return "Enter a name.";
  }
  const taken = categories.find(
    (category) =>
      category.id !== renamingId && comparableName(category.name) === comparableName(name),
  );
  return taken === undefined ? undefined : `${taken.name} already exists.`;
}

export function nextSheetOrder(categories: readonly Pick<Category, "sheetOrder">[]) {
  return Math.max(-1, ...categories.map((category) => category.sheetOrder)) + 1;
}

export function groupNames(categories: readonly Category[]) {
  return groupByParent(categories).map((group) => group.parent);
}

export function resolveGroup(categories: readonly Pick<Category, "parent">[], input: string) {
  const existing = categories.find(
    (category) => comparableName(category.parent) === comparableName(input),
  );
  return existing?.parent ?? ParentGroupSchema.safeParse(input.trim()).data;
}

export function categoryUsage(
  categoryIds: ReadonlySet<CategoryId>,
  transactions: readonly Pick<Transaction, "categoryId">[],
  accounts: readonly Pick<Account, "paydownCategoryId">[],
) {
  return (
    transactions.filter(
      (transaction) => transaction.categoryId !== null && categoryIds.has(transaction.categoryId),
    ).length +
    accounts.filter(
      (account) => account.paydownCategoryId !== null && categoryIds.has(account.paydownCategoryId),
    ).length
  );
}
