import { HORIZONS } from "./category.ts";
import { ownersInScope } from "./scope.ts";
import type { z } from "zod";

import { CategoryTypeSchema, DkkSchema, IsoDateSchema } from "./schemas.ts";
import type {
  Account,
  AccountId,
  Category,
  CategoryType,
  IsoDate,
  JointTransfer,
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

export function actualFlows({
  categories,
  transactions,
  accountOwners,
  scope,
  today,
  window,
}: {
  categories: readonly Pick<Category, "id" | "type">[];
  transactions: readonly Pick<
    Transaction,
    "date" | "amount" | "categoryId" | "accountId" | "counterpartAccountId"
  >[];
  accountOwners: ReadonlyMap<AccountId, Owner>;
  scope: Scope;
  today: IsoDate;
  window: { months: number; days: number };
}) {
  const owners = ownersInScope(scope);
  const isInScope = (accountId: AccountId | null) => {
    const owner = accountId === null ? undefined : accountOwners.get(accountId);
    return owner !== undefined && owners.includes(owner);
  };
  const typeById = new Map(categories.map((category) => [category.id, category.type]));
  const from = addDays(today, -window.days);
  const raw = emptyFlows();
  for (const transaction of transactions) {
    const type = transaction.categoryId === null ? undefined : typeById.get(transaction.categoryId);
    if (
      type === undefined ||
      transaction.date <= from ||
      transaction.date > today ||
      !isInScope(transaction.accountId)
    ) {
      continue;
    }
    if (type === "transfer") {
      if (!isInScope(transaction.counterpartAccountId)) {
        raw.transfersIn -= transaction.amount;
      }
    } else {
      raw[type] += transaction.amount * flowSign(type);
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
  jointTransfers,
}: {
  categories: readonly Pick<Category, "type" | "budgets">[];
  jointTransfers: JointTransfers;
}) {
  const need = categories
    .filter((category) => JOINT_OUTFLOW_TYPES.some((type) => type === category.type))
    .reduce((total, category) => total + category.budgets.joint, 0);
  const total = jointTransfers.martin + jointTransfers.vibeke;
  return {
    need,
    total,
    gap: total - need,
    evenSplit: DkkSchema.parse(Math.ceil(need / 2 / SPLIT_ROUNDING) * SPLIT_ROUNDING),
  };
}
