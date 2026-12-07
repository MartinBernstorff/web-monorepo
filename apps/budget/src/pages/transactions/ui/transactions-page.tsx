import { useHotkey } from "@tanstack/react-hotkeys";
import { Input, Kbd, cn, formatDkk, useIsMobile } from "@web-monorepo/ui-lib";
import { useRef, useState } from "react";

import {
  CategorySelect,
  OwnerTag,
  SCOPE_NOTES,
  SearchQuerySchema,
  amountInScope,
  recategorizeTransactions,
  transactionMatchesSearch,
  useAccounts,
  useBudgetCollections,
  useCategories,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type { Scope } from "../../../entities/budget/index.ts";
import { formatIsoDate } from "../../../shared/lib/date.ts";

const MAX_ROWS = 200;
const SEARCH_HOTKEY = "/";

export function TransactionsPage({ scope }: { scope: Scope }) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const accounts = useAccounts();
  const transactions = useTransactions();
  const [search, setSearch] = useState(SearchQuerySchema.parse(""));
  const searchRef = useRef<HTMLInputElement>(null);
  const isMobile = useIsMobile();

  useHotkey(SEARCH_HOTKEY, () => {
    searchRef.current?.focus();
  });

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const rows = transactions
    .filter((transaction) => {
      const account = accountById.get(transaction.accountId);
      return (
        account !== undefined &&
        amountInScope(transaction, scope) !== undefined &&
        transactionMatchesSearch(
          transaction,
          {
            account,
            category:
              transaction.categoryId === null
                ? undefined
                : categoryById.get(transaction.categoryId),
          },
          search,
        )
      );
    })
    .slice(0, MAX_ROWS);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Transactions</h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            {SCOPE_NOTES[scope]} Change a category inline; ownership comes from the account.
          </p>
        </div>
        <label className="relative flex w-72 items-center">
          <span className="sr-only">Search transactions</span>
          <Input
            ref={searchRef}
            type="search"
            placeholder="Search description, category or account…"
            aria-keyshortcuts={SEARCH_HOTKEY}
            value={search}
            onChange={(event) => {
              setSearch(SearchQuerySchema.parse(event.currentTarget.value));
            }}
          />
          {isMobile ? undefined : (
            <Kbd aria-hidden="true" className="pointer-events-none absolute right-2">
              {SEARCH_HOTKEY}
            </Kbd>
          )}
        </label>
      </header>

      <div className="overflow-x-auto rounded-xl border bg-card p-2">
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No transactions.</p>
        ) : (
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-2 py-1.5 font-medium">Date</th>
                <th className="px-2 py-1.5 font-medium">Description</th>
                <th className="px-2 py-1.5 font-medium">Account</th>
                <th className="px-2 py-1.5 text-right font-medium">Amount</th>
                <th className="px-2 py-1.5 font-medium">Category</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((transaction) => {
                const account = accountById.get(transaction.accountId);
                const amount = amountInScope(transaction, scope) ?? 0;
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
                        amount < 0 && "text-success-foreground",
                      )}
                    >
                      {formatDkk(-amount)}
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
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Showing {rows.length} most recent</p>
    </div>
  );
}
