import {
  SCOPE_NOTES,
  amountInScope,
  useAccounts,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type { IsoDate, Scope, SearchQuery } from "../../../entities/budget/index.ts";
import { TransactionTable, transactionColumns } from "../../../features/transaction-table/index.ts";
import type {
  TransactionFilter,
  TransactionRow,
} from "../../../features/transaction-table/index.ts";

const columns = transactionColumns<TransactionRow>();

export function TransactionsPage({
  scope,
  initialSearch,
  date,
  onShowTransactions,
}: {
  scope: Scope;
  initialSearch: SearchQuery | undefined;
  date: IsoDate | undefined;
  onShowTransactions: (filter: TransactionFilter) => void;
}) {
  const accounts = useAccounts();
  const transactions = useTransactions();

  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const rows = transactions.flatMap((transaction) => {
    const account = accountById.get(transaction.accountId);
    const amount = amountInScope(transaction, scope);
    return account === undefined || amount === undefined ? [] : [{ transaction, account, amount }];
  });

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Transactions</h1>
        <p className="mt-1 max-w-xl text-sm text-muted-foreground">
          {SCOPE_NOTES[scope]} Change a category inline; ownership comes from the account.
        </p>
      </header>
      <TransactionTable
        rows={rows}
        columns={columns}
        emptyText="No transactions."
        initialSearch={initialSearch}
        date={date}
        onShowTransactions={onShowTransactions}
      />
    </div>
  );
}
