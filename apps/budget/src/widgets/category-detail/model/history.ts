import { DkkSchema, IsoDateSchema, flowSign } from "../../../entities/budget/index.ts";
import type {
  AccountId,
  Category,
  IsoDate,
  Owner,
  Transaction,
} from "../../../entities/budget/index.ts";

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

export function monthlyHistory({
  category,
  transactions,
  accountOwners,
  owners,
  today,
  months,
}: {
  category: Pick<Category, "id" | "type">;
  transactions: readonly Pick<Transaction, "date" | "amount" | "categoryId" | "accountId">[];
  accountOwners: ReadonlyMap<AccountId, Owner>;
  owners: readonly Owner[];
  today: IsoDate;
  months: number;
}) {
  const series = Array.from({ length: months }, (_, index) => {
    const monthsBack = months - 1 - index;
    return {
      start: monthStart(today, monthsBack),
      end: monthStart(today, monthsBack - 1),
      amount: 0,
      isPartial: monthsBack === 0,
    };
  });
  const first = series[0]?.start;
  if (first === undefined) {
    return series;
  }
  const sign = flowSign(category.type);
  for (const transaction of transactions) {
    const owner = accountOwners.get(transaction.accountId);
    if (
      transaction.categoryId !== category.id ||
      transaction.date < first ||
      owner === undefined ||
      !owners.includes(owner)
    ) {
      continue;
    }
    const month = series.find(
      ({ start, end }) => transaction.date >= start && transaction.date < end,
    );
    if (month !== undefined) {
      month.amount += transaction.amount * sign;
    }
  }
  return series;
}
