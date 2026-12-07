import { HORIZONS } from "./category.ts";
import { ownersInScope } from "./scope.ts";
import type { z } from "zod";

import { CategoryTypeSchema, IsoDateSchema } from "./schemas.ts";
import type {
  Account,
  AccountId,
  Category,
  CategoryType,
  IsoDate,
  Owner,
  Scope,
  Transaction,
} from "./schemas.ts";

export const BudgetableTypeSchema = CategoryTypeSchema.exclude(["transfer"]);
export type BudgetableType = z.infer<typeof BudgetableTypeSchema>;
export const BUDGETABLE_TYPES = BudgetableTypeSchema.options;

export const PERSONAL_OWNERS = ["martin", "vibeke"] as const satisfies readonly Owner[];
export type JointTransfers = Record<(typeof PERSONAL_OWNERS)[number], number>;
export const NO_JOINT_TRANSFERS: JointTransfers = { martin: 0, vibeke: 0 };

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

export function budgetFor(category: Pick<Category, "budgets">, owners: readonly Owner[]) {
  return owners.reduce((total, owner) => total + category.budgets[owner], 0);
}

export function flowSign(type: CategoryType) {
  return type === "income" ? -1 : 1;
}

export function actualFor({
  category,
  transactions,
  accountOwners,
  owners,
  today,
  window = HORIZONS[category.horizon],
}: {
  category: Pick<Category, "id" | "type" | "horizon">;
  transactions: readonly Pick<Transaction, "date" | "amount" | "categoryId" | "accountId">[];
  accountOwners: ReadonlyMap<AccountId, Owner>;
  owners: readonly Owner[];
  today: IsoDate;
  window?: { months: number; days: number };
}) {
  const from = addDays(today, -window.days);
  let total = 0;
  for (const transaction of transactions) {
    const owner = accountOwners.get(transaction.accountId);
    if (
      transaction.categoryId === category.id &&
      transaction.date > from &&
      transaction.date <= today &&
      owner !== undefined &&
      owners.includes(owner)
    ) {
      total += transaction.amount;
    }
  }
  return (total * flowSign(category.type)) / window.months;
}

export function accountOwnerMap(accounts: readonly Pick<Account, "id" | "owner">[]) {
  return new Map(accounts.map((account) => [account.id, account.owner]));
}

export function badness(type: CategoryType, actual: number, budget: number) {
  const diff = actual - budget;
  return type === "fixed" || type === "variable" ? diff : -diff;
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
  categories: readonly Pick<Category, "type" | "budgets">[];
  scope: Scope;
  jointTransfers?: JointTransfers;
}) {
  const owners = ownersInScope(scope);
  const raw = emptyFlows();
  for (const category of categories) {
    if (isBudgetable(category)) {
      raw[category.type] += budgetFor(category, owners);
    }
  }
  for (const person of PERSONAL_OWNERS) {
    if (!owners.includes(person)) {
      raw.transfersIn += jointTransfers[person];
    }
  }
  return finishFlows(raw);
}
