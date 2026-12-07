import {
  SCOPE_NOTES,
  amountInScope,
  useAccounts,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type { Scope } from "../../../entities/budget/index.ts";
import { TransactionTable, transactionColumns } from "../../../widgets/transaction-table/index.ts";
import type { TransactionRow } from "../../../widgets/transaction-table/index.ts";

const columns = transactionColumns<TransactionRow>();

export function TransactionsPage({ scope }: { scope: Scope }) {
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
      <TransactionTable rows={rows} columns={columns} emptyText="No transactions." />
    </div>
  );
}
