import { IsoDateSchema, accountWeight } from "../../../entities/budget/index.ts";
import type {
  Account,
  CategoryId,
  CategoryType,
  IsoDate,
  Scope,
  Transaction,
} from "../../../entities/budget/index.ts";

type HistoryTransaction = Pick<Transaction, "date" | "amount" | "categoryId" | "accountId">;

function sumSince(
  transactions: readonly HistoryTransaction[],
  date: IsoDate,
  today: IsoDate,
  matches: (transaction: HistoryTransaction) => boolean,
) {
  let total = 0;
  for (const transaction of transactions) {
    if (transaction.date > date && transaction.date <= today && matches(transaction)) {
      total += transaction.amount;
    }
  }
  return total;
}

export function balanceAt({
  account,
  transactions,
  categoryTypes,
  date,
  today,
}: {
  account: Account;
  transactions: readonly HistoryTransaction[];
  categoryTypes: ReadonlyMap<CategoryId, CategoryType>;
  date: IsoDate;
  today: IsoDate;
}) {
  const { savingsFromAccountId, paydownCategoryId } = account;
  if (account.kind === "liquid") {
    return account.balance + sumSince(transactions, date, today, (t) => t.accountId === account.id);
  }
  if (account.kind === "asset" && savingsFromAccountId !== null) {
    return (
      account.balance -
      sumSince(
        transactions,
        date,
        today,
        (t) =>
          t.accountId === savingsFromAccountId &&
          t.categoryId !== null &&
          categoryTypes.get(t.categoryId) === "saving",
      )
    );
  }
  if (account.kind === "debt" && paydownCategoryId !== null) {
    return (
      account.balance -
      sumSince(transactions, date, today, (t) => t.categoryId === paydownCategoryId)
    );
  }
  return account.balance;
}

export function totalsAt({
  accounts,
  scope,
  ...history
}: {
  accounts: readonly Account[];
  scope: Scope;
  transactions: readonly HistoryTransaction[];
  categoryTypes: ReadonlyMap<CategoryId, CategoryType>;
  date: IsoDate;
  today: IsoDate;
}) {
  let liquidity = 0;
  let netWorth = 0;
  for (const account of accounts) {
    const weight = accountWeight(account, scope);
    if (weight === 0) {
      continue;
    }
    const balance = balanceAt({ account, ...history }) * weight;
    netWorth += balance;
    if (account.kind === "liquid") {
      liquidity += balance;
    }
  }
  return { liquidity, netWorth };
}

const NET_WORTH_HISTORY_MONTHS = 24;

function monthEndBefore(today: IsoDate, monthsBack: number) {
  const date = new Date(`${today}T00:00:00Z`);
  return IsoDateSchema.parse(
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1 - monthsBack, 0))
      .toISOString()
      .slice(0, 10),
  );
}

export function netWorthHistory({
  accounts,
  scope,
  transactions,
  categoryTypes,
  today,
}: {
  accounts: readonly Account[];
  scope: Scope;
  transactions: readonly HistoryTransaction[];
  categoryTypes: ReadonlyMap<CategoryId, CategoryType>;
  today: IsoDate;
}) {
  return Array.from({ length: NET_WORTH_HISTORY_MONTHS }, (_, index) => {
    const monthsBack = NET_WORTH_HISTORY_MONTHS - 1 - index;
    const date = monthsBack === 0 ? today : monthEndBefore(today, monthsBack);
    const { netWorth } = totalsAt({ accounts, scope, transactions, categoryTypes, date, today });
    return { date, netWorth, isToday: monthsBack === 0 };
  });
}
