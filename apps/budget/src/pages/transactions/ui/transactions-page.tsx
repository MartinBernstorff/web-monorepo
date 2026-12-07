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
import type { Scope, Transaction, TransactionId } from "../../../entities/budget/index.ts";
import { formatIsoDate } from "../../../shared/lib/date.ts";

const MAX_ROWS = 200;
const SEARCH_HOTKEY = "/";
const BULK_MOVE_HOTKEY = "M";

export function TransactionsPage({ scope }: { scope: Scope }) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const accounts = useAccounts();
  const transactions = useTransactions();
  const [search, setSearch] = useState(SearchQuerySchema.parse(""));
  const [selected, setSelected] = useState<ReadonlySet<TransactionId>>(new Set());
  const searchRef = useRef<HTMLInputElement>(null);
  const bulkMoveRef = useRef<HTMLInputElement>(null);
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
  const selectedRows = rows.filter((transaction) => selected.has(transaction.id));
  const selectedCategoryIds = new Set(selectedRows.map((transaction) => transaction.categoryId));
  const sharedCategoryId =
    selectedCategoryIds.size === 1 ? (selectedRows[0]?.categoryId ?? null) : null;

  useHotkey(
    BULK_MOVE_HOTKEY,
    () => {
      bulkMoveRef.current?.focus();
    },
    { enabled: selectedRows.length > 0 },
  );

  const toggleRows = (toggled: readonly Transaction[], isSelected: boolean) => {
    const next = new Set(selected);
    for (const row of toggled) {
      if (isSelected) {
        next.add(row.id);
      } else {
        next.delete(row.id);
      }
    }
    setSelected(next);
  };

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

      <div
        className={cn(
          "flex min-h-8 items-center justify-end gap-2 text-sm",
          selectedRows.length === 0 && "invisible",
        )}
      >
        <label className="flex items-center gap-2">
          {selectedRows.length} selected · Move to
          <CategorySelect
            ref={bulkMoveRef}
            size="sm"
            aria-keyshortcuts={BULK_MOVE_HOTKEY}
            categories={categories}
            value={sharedCategoryId}
            disabled={selectedRows.length === 0}
            onCategoryChange={(category) => {
              recategorizeTransactions({ collections, transactions: selectedRows, category });
              setSelected(new Set());
            }}
          />
        </label>
        {isMobile ? undefined : <Kbd aria-hidden="true">{BULK_MOVE_HOTKEY}</Kbd>}
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card p-2">
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No transactions.</p>
        ) : (
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="w-7 px-2 py-1.5">
                  <input
                    type="checkbox"
                    aria-label="Select all shown transactions"
                    checked={selectedRows.length === rows.length}
                    onChange={(event) => {
                      toggleRows(rows, event.currentTarget.checked);
                    }}
                  />
                </th>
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
                    <td className="px-2 py-1">
                      <input
                        type="checkbox"
                        aria-label={`Select ${transaction.description} on ${formatIsoDate(transaction.date)}`}
                        checked={selected.has(transaction.id)}
                        onChange={(event) => {
                          toggleRows([transaction], event.currentTarget.checked);
                        }}
                      />
                    </td>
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
                          toggleRows([transaction], false);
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
