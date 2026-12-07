import { Badge, Button, HotkeyButton, cn, formatDkk } from "@web-monorepo/ui-lib";

import {
  CategorySelect,
  OwnerTag,
  recategorizeTransactions,
  runUndoableRowChanges,
  useAccounts,
  useBudgetCollections,
  useCategories,
  useTransactions,
} from "../../../entities/budget/index.ts";
import { formatIsoDate } from "../../../shared/lib/date.ts";
import { acceptSuggestionChanges, suggestCategoriesByMerchant } from "../model/suggestion.ts";

const ACCEPT_ALL_HOTKEY = "A";

export function InboxPage() {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const accounts = useAccounts();
  const transactions = useTransactions();

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const suggestions = suggestCategoriesByMerchant(transactions, categories);
  const rows = transactions.filter((transaction) => transaction.categoryId === null);
  const acceptAllChanges = acceptSuggestionChanges(rows, suggestions);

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

      <div className="overflow-x-auto rounded-xl border bg-card p-2">
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Nothing to categorize.</p>
        ) : (
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-2 py-1.5 font-medium">Date</th>
                <th className="px-2 py-1.5 font-medium">Description</th>
                <th className="px-2 py-1.5 font-medium">Account</th>
                <th className="px-2 py-1.5 text-right font-medium">Amount</th>
                <th className="px-2 py-1.5 font-medium">Category</th>
                <th className="px-2 py-1.5 font-medium">
                  <span className="sr-only">Suggestion</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((transaction) => {
                const account = accountById.get(transaction.accountId);
                const suggestionId = suggestions.get(transaction.description);
                const suggestion =
                  suggestionId === undefined ? undefined : categoryById.get(suggestionId);
                return (
                  <tr key={transaction.id} className="border-b border-border/50 last:border-0">
                    <td className="px-2 py-1 whitespace-nowrap text-muted-foreground">
                      {formatIsoDate(transaction.date)}
                    </td>
                    <td className="px-2 py-1">{transaction.description}</td>
                    <td className="px-2 py-1 whitespace-nowrap text-muted-foreground">
                      {account?.name}{" "}
                      {account === undefined ? undefined : <OwnerTag owner={account.owner} />}
                    </td>
                    <td
                      className={cn(
                        "px-2 py-1 text-right whitespace-nowrap",
                        transaction.amount < 0 && "text-success-foreground",
                      )}
                    >
                      {formatDkk(-transaction.amount)}
                    </td>
                    <td className="px-2 py-1">
                      <CategorySelect
                        aria-label={`Category for ${transaction.description}`}
                        variant="ghost"
                        size="sm"
                        categories={categories}
                        value={transaction.categoryId}
                        onCategoryChange={(category) => {
                          recategorizeTransactions({
                            collections,
                            transactions: [transaction],
                            category,
                          });
                        }}
                      />
                    </td>
                    <td className="px-2 py-1">
                      {suggestion === undefined ? undefined : (
                        <Button
                          variant="outline"
                          size="xs"
                          aria-label={`Accept ${suggestion.name} for ${transaction.description}`}
                          onClick={() => {
                            recategorizeTransactions({
                              collections,
                              transactions: [transaction],
                              category: suggestion,
                            });
                          }}
                        >
                          → {suggestion.name}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function InboxCountBadge() {
  const count = useTransactions().filter((transaction) => transaction.categoryId === null).length;
  return count === 0 ? undefined : <Badge variant="secondary">{count}</Badge>;
}
