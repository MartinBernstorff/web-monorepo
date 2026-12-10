import {
  DkkSchema,
  IsoDateSchema,
  amountForWeights,
  flowSign,
} from "../../../entities/budget/index.ts";
import type {
  AccountId,
  Category,
  IsoDate,
  OwnerWeights,
  Transaction,
} from "../../../entities/budget/index.ts";
import { z } from "zod";

const FINE_ROUNDING_LIMIT = 200;

export function roundBudget(monthlyAmount: number) {
  const step = Math.abs(monthlyAmount) < FINE_ROUNDING_LIMIT ? 10 : 50;
  const rounded = Math.round(monthlyAmount / step) * step;
  return DkkSchema.parse(Object.is(rounded, -0) ? 0 : rounded);
}

function monthStart(today: IsoDate, monthsBack: number) {
  const [year = 0, month = 1] = today.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1 - monthsBack, 1));
  return IsoDateSchema.parse(start.toISOString().slice(0, 10));
}

type AccountFlow = { positive: number; negative: number };

export function monthlyHistory({
  category,
  transactions,
  weights,
  today,
  months,
}: {
  category: Pick<Category, "id" | "type">;
  transactions: readonly Pick<Transaction, "date" | "shares" | "categoryId" | "accountId">[];
  weights: OwnerWeights;
  today: IsoDate;
  months: number;
}) {
  const series = Array.from({ length: months }, (_, index) => {
    const monthsBack = months - 1 - index;
    return {
      start: monthStart(today, monthsBack),
      end: monthStart(today, monthsBack - 1),
      amount: 0,
      byAccount: new Map<AccountId, AccountFlow>(),
      isPartial: monthsBack === 0,
    };
  });
  const first = series[0]?.start;
  if (first === undefined) {
    return series;
  }
  const sign = flowSign(category.type);
  for (const transaction of transactions) {
    const amount = amountForWeights(transaction, weights);
    if (
      transaction.categoryId !== category.id ||
      transaction.date < first ||
      amount === undefined
    ) {
      continue;
    }
    const month = series.find(
      ({ start, end }) => transaction.date >= start && transaction.date < end,
    );
    if (month !== undefined) {
      const signed = amount * sign;
      const flow = month.byAccount.get(transaction.accountId) ?? { positive: 0, negative: 0 };
      month.amount += signed;
      month.byAccount.set(transaction.accountId, {
        positive: flow.positive + Math.max(signed, 0),
        negative: flow.negative + Math.min(signed, 0),
      });
    }
  }
  return series;
}

type History = ReturnType<typeof monthlyHistory>;

export function accountsByTotal(history: History) {
  const totals = new Map<AccountId, number>();
  for (const month of history) {
    for (const [accountId, { positive, negative }] of month.byAccount) {
      totals.set(accountId, (totals.get(accountId) ?? 0) + positive - negative);
    }
  }
  return [...totals]
    .filter(([, total]) => total > 0)
    .toSorted(([, a], [, b]) => b - a)
    .map(([accountId]) => accountId);
}

export const MonthRangeSchema = z.object({ from: IsoDateSchema, to: IsoDateSchema });
export type MonthRange = z.infer<typeof MonthRangeSchema>;

export function monthRangeBetween(history: History, anchorIndex: number, otherIndex: number) {
  const first = history[Math.min(anchorIndex, otherIndex)];
  const last = history[Math.max(anchorIndex, otherIndex)];
  if (first === undefined || last === undefined) {
    return;
  }
  return MonthRangeSchema.parse({ from: first.start, to: last.end });
}

export function isInRange(date: IsoDate, range: MonthRange) {
  return date >= range.from && date < range.to;
}

export function averageInRange(history: History, range: MonthRange) {
  const months = history.filter((month) => isInRange(month.start, range));
  const total = months.reduce((sum, month) => sum + month.amount, 0);
  return months.length === 0 ? 0 : total / months.length;
}
