import {
  amountInScope,
  useAccounts,
  useCategories,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type { Scope } from "../../../entities/budget/index.ts";
import { TransactionTable, transactionColumns } from "../../../features/transaction-table/index.ts";
import type {
  TransactionRow,
  TransactionView,
  TransactionViewChange,
} from "../../../features/transaction-table/index.ts";

const columns = transactionColumns<TransactionRow>();

export function TransactionsPage({
  scope,
  view,
  onViewChange,
}: {
  scope: Scope;
  view: TransactionView;
  onViewChange: TransactionViewChange;
}) {
  const accounts = useAccounts();
  const transactions = useTransactions();

  const categories = useCategories();
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const rows = transactions.flatMap((transaction) => {
    const account = accountById.get(transaction.accountId);
    const amount = amountInScope(transaction, scope);
    return account === undefined || amount === undefined
      ? []
      : [
          {
            transaction,
            account,
            category:
              transaction.categoryId === null
                ? undefined
                : categoryById.get(transaction.categoryId),
            amount,
          },
        ];
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <TransactionTable
        rows={rows}
        columns={columns}
        emptyText="No transactions."
        view={view}
        onViewChange={onViewChange}
        onShowTransactions={(patch) => {
          onViewChange({ ...view, ...patch });
        }}
      />
    </div>
  );
}
