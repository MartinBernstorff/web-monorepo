import { useHotkey } from "@tanstack/react-hotkeys";
import {
  createColumnHelper,
  flexRender,
  rowSelectionFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import type { ColumnDef, Row } from "@tanstack/react-table";
import { Input, Kbd, cn, formatDkk, useIsMobile } from "@web-monorepo/ui-lib";
import { useRef, useState } from "react";

import {
  CategorySelect,
  OwnerTag,
  SearchQuerySchema,
  recategorizeTransactions,
  transactionMatchesSearch,
  useBudgetCollections,
  useCategories,
} from "../../../entities/budget/index.ts";
import type { Account, Transaction } from "../../../entities/budget/index.ts";
import { formatIsoDate } from "../../../shared/lib/date.ts";

const MAX_ROWS = 200;
const SEARCH_HOTKEY = "/";
const BULK_MOVE_HOTKEY = "M";

export type TransactionRow = { transaction: Transaction; account: Account; amount: number };

const features = tableFeatures({ rowSelectionFeature });
type Features = typeof features;
export type TableRow<TRow extends TransactionRow> = Row<Features, TRow>;

export function transactionColumnHelper<TRow extends TransactionRow>() {
  return createColumnHelper<Features, TRow>();
}

const COLUMN_CLASSES: Partial<Record<string, string>> = {
  select: "w-7",
  date: "whitespace-nowrap text-muted-foreground",
  account: "whitespace-nowrap text-muted-foreground",
  amount: "text-right whitespace-nowrap",
};

function CategoryCell<TRow extends TransactionRow>({ row }: { row: TableRow<TRow> }) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const { transaction } = row.original;
  return (
    <CategorySelect
      aria-label={`Category for ${transaction.description}`}
      variant="ghost"
      size="sm"
      categories={categories}
      value={transaction.categoryId}
      onCategoryChange={(category) => {
        row.toggleSelected(false);
        recategorizeTransactions({ collections, transactions: [transaction], category });
      }}
    />
  );
}

export function transactionColumns<TRow extends TransactionRow>() {
  const helper = transactionColumnHelper<TRow>();
  return helper.columns([
    helper.display({
      id: "select",
      header: ({ table }) => (
        <input
          type="checkbox"
          aria-label="Select all shown transactions"
          checked={table.getIsAllRowsSelected()}
          onChange={table.getToggleAllRowsSelectedHandler()}
        />
      ),
      cell: ({ row }) => (
        <input
          type="checkbox"
          aria-label={`Select ${row.original.transaction.description} on ${formatIsoDate(row.original.transaction.date)}`}
          checked={row.getIsSelected()}
          onChange={row.getToggleSelectedHandler()}
        />
      ),
    }),
    helper.accessor((row) => row.transaction.date, {
      id: "date",
      header: "Date",
      cell: (info) => formatIsoDate(info.getValue()),
    }),
    helper.accessor((row) => row.transaction.description, {
      id: "description",
      header: "Description",
    }),
    helper.accessor((row) => row.account, {
      id: "account",
      header: "Account",
      cell: (info) => (
        <>
          {info.getValue().name} <OwnerTag owner={info.getValue().owner} />
        </>
      ),
    }),
    helper.accessor((row) => row.amount, {
      id: "amount",
      header: "Amount",
      cell: (info) => (
        <span className={cn(info.getValue() < 0 && "text-success-foreground")}>
          {formatDkk(-info.getValue())}
        </span>
      ),
    }),
    helper.display({ id: "category", header: "Category", cell: CategoryCell }),
  ]);
}

export function TransactionTable<TRow extends TransactionRow>({
  rows,
  columns,
  emptyText,
}: {
  rows: readonly TRow[];
  columns: readonly ColumnDef<Features, TRow, unknown>[];
  emptyText: string;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const [search, setSearch] = useState(SearchQuerySchema.parse(""));
  const searchRef = useRef<HTMLInputElement>(null);
  const bulkMoveRef = useRef<HTMLInputElement>(null);
  const isMobile = useIsMobile();

  useHotkey(SEARCH_HOTKEY, () => {
    searchRef.current?.focus();
  });

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const shownRows = rows
    .filter(({ transaction, account }) =>
      transactionMatchesSearch(
        transaction,
        {
          account,
          category:
            transaction.categoryId === null ? undefined : categoryById.get(transaction.categoryId),
        },
        search,
      ),
    )
    .slice(0, MAX_ROWS);

  const table = useTable({
    features,
    columns,
    data: shownRows,
    getRowId: (row) => row.transaction.id,
  });
  const selectedRows = table.getSelectedRowModel().rows.map((row) => row.original.transaction);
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

  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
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
        <div
          className={cn(
            "flex items-center gap-2 text-sm",
            selectedRows.length === 0 && "invisible",
          )}
        >
          <label className="flex items-center gap-2 whitespace-nowrap">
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
                table.resetRowSelection();
              }}
            />
          </label>
          {isMobile ? undefined : <Kbd aria-hidden="true">{BULK_MOVE_HOTKEY}</Kbd>}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card p-2">
        {shownRows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">{emptyText}</p>
        ) : (
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              {table.getHeaderGroups().map((headerGroup) => (
                <tr
                  key={headerGroup.id}
                  className="border-b text-left text-xs text-muted-foreground"
                >
                  {headerGroup.headers.map((header) => (
                    <th
                      key={header.id}
                      className={cn("px-2 py-1.5 font-medium", COLUMN_CLASSES[header.column.id])}
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="border-b border-border/50 last:border-0">
                  {row.getAllCells().map((cell) => (
                    <td key={cell.id} className={cn("px-2 py-1", COLUMN_CLASSES[cell.column.id])}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Showing {shownRows.length} most recent</p>
    </div>
  );
}
