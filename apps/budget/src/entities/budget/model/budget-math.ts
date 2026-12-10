import { HORIZONS } from "./category.ts";
import { amountForWeights, ownerWeight, peopleInScope, scopeWeights } from "./scope.ts";
import type { OwnerWeights } from "./scope.ts";
import type { z } from "zod";

import { CategoryTypeSchema, DkkSchema, IsoDateSchema, PersonSchema } from "./schemas.ts";
import type {
  Account,
  Category,
  CategoryType,
  IsoDate,
  JointTransfer,
  Person,
  Scope,
  Transaction,
} from "./schemas.ts";

export const BudgetableTypeSchema = CategoryTypeSchema.exclude(["transfer"]);
export type BudgetableType = z.infer<typeof BudgetableTypeSchema>;
export const BUDGETABLE_TYPES = BudgetableTypeSchema.options;

export type JointTransfers = Record<Person, number>;
export const NO_JOINT_TRANSFERS: JointTransfers = { martin: 0, vibeke: 0 };

export function jointTransferAmounts(rows: readonly JointTransfer[]): JointTransfers {
  const amounts = { ...NO_JOINT_TRANSFERS };
  for (const row of rows) {
    amounts[row.owner] = row.monthlyAmount;
  }
  return amounts;
}

export function isBudgetable<Row extends Pick<Category, "type">>(
  category: Row,
): category is Row & { type: BudgetableType } {
  return category.type !== "transfer";
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const shifted = new Date(`${date}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return IsoDateSchema.parse(shifted.toISOString().slice(0, 10));
}

export function budgetFor(category: Pick<Category, "budgets">, scope: Scope) {
  return peopleInScope(scope).reduce((total, person) => total + category.budgets[person], 0);
}

export function flowSign(type: CategoryType) {
  return type === "income" ? -1 : 1;
}

export function actualFor({
  category,
  transactions,
  weights,
  today,
  window = HORIZONS[category.horizon],
}: {
  category: Pick<Category, "id" | "type" | "horizon">;
  transactions: readonly Pick<Transaction, "date" | "shares" | "categoryId">[];
  weights: OwnerWeights;
  today: IsoDate;
  window?: { months: number; days: number };
}) {
  const from = addDays(today, -window.days);
  let total = 0;
  for (const transaction of transactions) {
    if (
      transaction.categoryId === category.id &&
      transaction.date > from &&
      transaction.date <= today
    ) {
      total += amountForWeights(transaction, weights) ?? 0;
    }
  }
  return (total * flowSign(category.type)) / window.months;
}

export function badness(type: CategoryType, actual: number, budget: number) {
  const diff = actual - budget;
  return type === "fixed" || type === "variable" ? diff : -diff;
}

export function roundVariance(diff: number, budget: number) {
  const magnitude = Math.abs(budget);
  const step = magnitude > 1000 ? 100 : magnitude > 200 ? 50 : 10;
  return Math.sign(diff) * Math.round(Math.abs(diff) / step) * step;
}

export function emptyFlows() {
  return { income: 0, transfersIn: 0, fixed: 0, variable: 0, saving: 0, debt: 0 };
}
export type RawFlows = ReturnType<typeof emptyFlows>;

export function finishFlows(raw: RawFlows) {
  const consumption = raw.fixed + raw.variable;
  const netWorthChange = raw.saving + raw.debt;
  return {
    ...raw,
    consumption,
    netWorthChange,
    cashflow: raw.income + raw.transfersIn - consumption - netWorthChange,
  };
}
export type Flows = ReturnType<typeof finishFlows>;

export function budgetFlows({
  categories,
  scope,
  jointTransfers = NO_JOINT_TRANSFERS,
}: {
  categories: readonly Pick<Category, "type" | "budgets" | "archived">[];
  scope: Scope;
  jointTransfers?: JointTransfers;
}) {
  const raw = emptyFlows();
  for (const category of categories) {
    if (isBudgetable(category) && !category.archived) {
      raw[category.type] += budgetFor(category, scope);
    }
  }
  for (const person of PersonSchema.options) {
    raw.transfersIn +=
      (ownerWeight("joint", scope) - ownerWeight(person, scope)) * jointTransfers[person];
  }
  return finishFlows(raw);
}

export function actualFlows({
  categories,
  transactions,
  scope,
  today,
  window,
}: {
  categories: readonly Pick<Category, "id" | "type">[];
  transactions: readonly Pick<Transaction, "date" | "shares" | "categoryId">[];
  scope: Scope;
  today: IsoDate;
  window: { months: number; days: number };
}) {
  const weights = scopeWeights(scope);
  const typeById = new Map(categories.map((category) => [category.id, category.type]));
  const from = addDays(today, -window.days);
  const raw = emptyFlows();
  for (const transaction of transactions) {
    const type = transaction.categoryId === null ? undefined : typeById.get(transaction.categoryId);
    const amount = amountForWeights(transaction, weights);
    if (
      type === undefined ||
      amount === undefined ||
      transaction.date <= from ||
      transaction.date > today
    ) {
      continue;
    }
    if (type === "transfer") {
      raw.transfersIn -= amount;
    } else {
      raw[type] += amount * flowSign(type);
    }
  }
  const perMonth = (total: number) => total / window.months;
  return finishFlows({
    income: perMonth(raw.income),
    transfersIn: perMonth(raw.transfersIn),
    fixed: perMonth(raw.fixed),
    variable: perMonth(raw.variable),
    saving: perMonth(raw.saving),
    debt: perMonth(raw.debt),
  });
}

const JOINT_OUTFLOW_TYPES = ["fixed", "variable", "saving", "debt"] as const;
const SPLIT_ROUNDING = 100;

export function jointFunding({
  categories,
  accounts,
  transactions,
  jointTransfers,
  today,
  window,
}: {
  categories: readonly Pick<Category, "id" | "type">[];
  accounts: readonly Pick<Account, "id" | "owner">[];
  transactions: readonly Pick<Transaction, "date" | "amount" | "categoryId" | "accountId">[];
  jointTransfers: JointTransfers;
  today: IsoDate;
  window: { months: number; days: number };
}) {
  const outflowCategories = new Set(
    categories
      .filter((category) => JOINT_OUTFLOW_TYPES.some((type) => type === category.type))
      .map((category) => category.id),
  );
  const jointAccounts = new Set(
    accounts.filter((account) => account.owner === "joint").map((account) => account.id),
  );
  const from = addDays(today, -window.days);
  const spent = transactions
    .filter(
      (transaction) =>
        transaction.categoryId !== null &&
        outflowCategories.has(transaction.categoryId) &&
        jointAccounts.has(transaction.accountId) &&
        transaction.date > from &&
        transaction.date <= today,
    )
    .reduce((total, transaction) => total + transaction.amount, 0);
  const need = spent / window.months;
  const total = jointTransfers.martin + jointTransfers.vibeke;
  return {
    need,
    total,
    gap: total - need,
    evenSplit: DkkSchema.parse(Math.ceil(need / 2 / SPLIT_ROUNDING) * SPLIT_ROUNDING),
  };
}
