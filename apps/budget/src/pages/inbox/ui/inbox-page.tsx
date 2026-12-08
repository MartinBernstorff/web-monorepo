import { Badge, Button, HotkeyButton } from "@web-monorepo/ui-lib";

import {
  recategorizeTransactions,
  runUndoableRowChanges,
  useAccounts,
  useBudgetCollections,
  useCategories,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type { Category, IsoDate, SearchQuery } from "../../../entities/budget/index.ts";
import {
  TransactionTable,
  transactionColumnHelper,
  transactionColumns,
} from "../../../features/transaction-table/index.ts";
import type {
  TableRow,
  TransactionFilter,
  TransactionRow,
} from "../../../features/transaction-table/index.ts";
import { acceptSuggestionChanges, suggestCategoriesByMerchant } from "../model/suggestion.ts";

const ACCEPT_ALL_HOTKEY = "A";

type InboxRow = TransactionRow & { suggestion: Category | undefined };

function SuggestionCell({ row }: { row: TableRow<InboxRow> }) {
  const collections = useBudgetCollections();
  const { transaction, suggestion } = row.original;
  return suggestion === undefined ? undefined : (
    <Button
      variant="outline"
      size="xs"
      aria-label={`Accept ${suggestion.name} for ${transaction.description}`}
      onClick={() => {
        row.toggleSelected(false);
        recategorizeTransactions({
          collections,
          transactions: [transaction],
          category: suggestion,
        });
      }}
    >
      → {suggestion.name}
    </Button>
  );
}

const helper = transactionColumnHelper<InboxRow>();
const columns = helper.columns([
  ...transactionColumns<InboxRow>(),
  helper.display({
    id: "suggestion",
    header: () => <span className="sr-only">Suggestion</span>,
    cell: SuggestionCell,
  }),
]);

export function InboxPage({
  initialSearch,
  date,
  onShowTransactions,
}: {
  initialSearch: SearchQuery | undefined;
  date: IsoDate | undefined;
  onShowTransactions: (filter: TransactionFilter) => void;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const accounts = useAccounts();
  const transactions = useTransactions();

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const suggestions = suggestCategoriesByMerchant(transactions, categories);
  const uncategorized = transactions.filter((transaction) => transaction.categoryId === null);
  const acceptAllChanges = acceptSuggestionChanges(uncategorized, suggestions);
  const rows = uncategorized.flatMap((transaction) => {
    const account = accountById.get(transaction.accountId);
    const suggestionId = suggestions.get(transaction.description);
    return account === undefined
      ? []
      : [
          {
            transaction,
            account,
            amount: transaction.amount,
            suggestion: suggestionId === undefined ? undefined : categoryById.get(suggestionId),
          },
        ];
  });

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">To categorize</h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            New rows without a category, from all accounts. Suggestions come from how the same
            merchant was categorized before.
          </p>
        </div>
        <HotkeyButton
          hotkey={ACCEPT_ALL_HOTKEY}
          disabled={acceptAllChanges.length === 0}
          onClick={() => {
            runUndoableRowChanges({
              collection: collections.transactions,
              changes: acceptAllChanges,
              message: `${acceptAllChanges.length === 1 ? "1 row" : `${acceptAllChanges.length} rows`} categorized`,
            });
          }}
        >
          Accept all {acceptAllChanges.length} suggestions
        </HotkeyButton>
      </header>
      <TransactionTable
        rows={rows}
        columns={columns}
        emptyText="Nothing to categorize."
        initialSearch={initialSearch}
        date={date}
        onShowTransactions={onShowTransactions}
      />
    </div>
  );
}

export function InboxCountBadge() {
  const count = useTransactions().filter((transaction) => transaction.categoryId === null).length;
  return count === 0 ? undefined : <Badge variant="secondary">{count}</Badge>;
}
