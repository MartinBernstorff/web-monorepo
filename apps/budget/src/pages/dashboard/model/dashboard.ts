import { z } from "zod";

import {
  CATEGORY_TYPE_LABELS,
  DkkSchema,
  HORIZONS,
  OWNER_LABELS,
  actualFor,
  badness,
  budgetFor,
  isBudgetable,
} from "../../../entities/budget/index.ts";
import type {
  AccountId,
  BudgetableType,
  Category,
  Flows,
  IsoDate,
  JointTransfers,
  Owner,
  Scope,
  Transaction,
} from "../../../entities/budget/index.ts";

export const AveragingWindowSchema = z.enum(["1m", "3m", "1y", "2y"]);
export type AveragingWindow = z.infer<typeof AveragingWindowSchema>;

const DAYS_PER_MONTH = 30.42;

function averagingWindow(label: string, months: number) {
  return { label, months, days: Math.round(months * DAYS_PER_MONTH) };
}

export const AVERAGING_WINDOWS = {
  "1m": averagingWindow("1 mth", 1),
  "3m": averagingWindow("3 mth", 3),
  "1y": averagingWindow("1 yr", 12),
  "2y": averagingWindow("2 yr", 24),
} as const satisfies Record<AveragingWindow, { label: string; months: number; days: number }>;

type PlanRow = {
  label: string;
  actual: number;
  budget: number;
  badness: number;
  type: BudgetableType | undefined;
};

function planRow(
  label: string,
  actual: number,
  budget: number,
  higherIsBetter: boolean,
  type?: BudgetableType,
): PlanRow {
  return {
    label,
    actual,
    budget,
    badness: higherIsBetter ? budget - actual : actual - budget,
    type,
  };
}

export function buildPlan({
  actual,
  budget,
  scope,
}: {
  actual: Flows;
  budget: Flows;
  scope: Scope;
}) {
  const otherPerson: Owner | undefined =
    scope === "martin" ? "vibeke" : scope === "vibeke" ? "martin" : undefined;
  const rows = [
    planRow(CATEGORY_TYPE_LABELS.income, actual.income, budget.income, true, "income"),
    ...(otherPerson === undefined
      ? []
      : [
          planRow(
            `Transfers in from ${OWNER_LABELS[otherPerson]}`,
            actual.transfersIn,
            budget.transfersIn,
            true,
          ),
        ]),
    planRow(CATEGORY_TYPE_LABELS.fixed, actual.fixed, budget.fixed, false, "fixed"),
    planRow(CATEGORY_TYPE_LABELS.variable, actual.variable, budget.variable, false, "variable"),
    planRow(CATEGORY_TYPE_LABELS.saving, actual.saving, budget.saving, true, "saving"),
    planRow(CATEGORY_TYPE_LABELS.debt, actual.debt, budget.debt, true, "debt"),
  ];
  const total = planRow("Cashflow", actual.cashflow, budget.cashflow, true);
  const maxAbsDiff = Math.max(
    ...[...rows, total].map((row) => Math.abs(row.actual - row.budget)),
    1,
  );
  return { rows, total, maxAbsDiff };
}

const BIGGEST_VARIANCES_LIMIT = 7;
const ON_BUDGET_TOLERANCE = 0.5;

export function biggestVariances({
  categories,
  transactions,
  accountOwners,
  owners,
  today,
}: {
  categories: readonly Category[];
  transactions: readonly Transaction[];
  accountOwners: ReadonlyMap<AccountId, Owner>;
  owners: readonly Owner[];
  today: IsoDate;
}) {
  return categories
    .filter((category) => isBudgetable(category) && category.type !== "income")
    .map((category) => {
      const actual = actualFor({ category, transactions, accountOwners, owners, today });
      const budget = budgetFor(category, owners);
      return {
        category,
        horizonLabel: HORIZONS[category.horizon].label,
        diff: actual - budget,
        badness: badness(category.type, actual, budget),
      };
    })
    .filter((row) => Math.abs(row.diff) > ON_BUDGET_TOLERANCE)
    .toSorted((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, BIGGEST_VARIANCES_LIMIT);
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

const millions = new Intl.NumberFormat("da-DK", { maximumFractionDigits: 2 });

export function formatDkkShort(value: number) {
  const magnitude = Math.abs(value);
  const short =
    magnitude >= 1e6
      ? `${millions.format(magnitude / 1e6)} mio.`
      : magnitude >= 1e3
        ? `${Math.round(magnitude / 1e3)}k`
        : `${Math.round(magnitude)}`;
  return `${value < 0 ? "−" : ""}${short}`;
}
