import { useHotkey } from "@tanstack/react-hotkeys";
import {
  createColumnHelper,
  flexRender,
  rowSelectionFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import type { ColumnDef, Row } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Virtualizer } from "@tanstack/react-virtual";
import { HotkeyButton, Input, Kbd, cn, formatDkk, useIsMobile } from "@web-monorepo/ui-lib";
import { createContext, use, useRef, useState } from "react";

import {
  CategorySelect,
  OwnerTag,
  SearchQuerySchema,
  recategorizeTransactions,
  transactionMatchesSearch,
  useBudgetCollections,
  useCategories,
} from "../../../entities/budget/index.ts";
import type { Account, IsoDate, SearchQuery, Transaction } from "../../../entities/budget/index.ts";
import { formatIsoDate } from "../../../shared/lib/date.ts";

const ESTIMATED_ROW_HEIGHT = 37;
const OVERSCAN_ROWS = 10;
const SEARCH_HOTKEY = "/";
const BULK_MOVE_HOTKEY = "M";
const CLEAR_DATE_HOTKEY = "X";

export type TransactionRow = { transaction: Transaction; account: Account; amount: number };

export type TransactionFilter = {
  search?: SearchQuery | undefined;
  date?: IsoDate | undefined;
};

const ShowTransactionsContext = createContext<(filter: TransactionFilter) => void>(() => {});

function neverDimmed() {
  return false;
}

const LINK_CLASS = "cursor-pointer text-left underline-offset-4 hover:underline";

const features = tableFeatures({ rowSelectionFeature });
type Features = typeof features;
export type TableRow<TRow extends TransactionRow> = Row<Features, TRow>;

export function transactionColumnHelper<TRow extends TransactionRow>() {
  return createColumnHelper<Features, TRow>();
}

const COLUMN_CLASSES: Partial<Record<string, string>> = {
  select: "w-8",
  date: "w-28 whitespace-nowrap text-muted-foreground",
  account: "w-52 truncate whitespace-nowrap text-muted-foreground",
  amount: "w-28 text-right whitespace-nowrap",
  category: "w-56",
  suggestion: "w-56",
};

type BodyVirtualizer = Virtualizer<HTMLTableSectionElement, HTMLTableRowElement>;

function observeViewportRect(
  _: BodyVirtualizer,
  onRect: (rect: { width: number; height: number }) => void,
) {
  const update = () => {
    onRect({ width: window.innerWidth, height: window.innerHeight });
  };
  update();
  window.addEventListener("resize", update, { passive: true });
  return () => {
    window.removeEventListener("resize", update);
  };
}

function observeViewportOffset(
  instance: BodyVirtualizer,
  onOffset: (offset: number, isScrolling: boolean) => void,
) {
  const update = () => {
    const top = instance.scrollElement?.getBoundingClientRect().top ?? 0;
    onOffset(Math.max(0, -top), false);
  };
  update();
  document.addEventListener("scroll", update, { capture: true, passive: true });
  window.addEventListener("resize", update, { passive: true });
  return () => {
    document.removeEventListener("scroll", update, { capture: true });
    window.removeEventListener("resize", update);
  };
}

function noScroll() {}

function VirtualRows<TRow extends TransactionRow>({
  rows,
  columnCount,
  isDimmed,
}: {
  rows: readonly TableRow<TRow>[];
  columnCount: number;
  isDimmed: (row: TRow) => boolean;
}) {
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => bodyRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: OVERSCAN_ROWS,
    getItemKey: (index) => rows[index]?.id ?? index,
    observeElementRect: observeViewportRect,
    observeElementOffset: observeViewportOffset,
    scrollToFn: noScroll,
  });
  const items = virtualizer.getVirtualItems();
  const paddingTop = items[0]?.start ?? 0;
  const paddingBottom = virtualizer.getTotalSize() - (items.at(-1)?.end ?? 0);
  return (
    <tbody ref={bodyRef}>
      {paddingTop > 0 ? (
        <tr aria-hidden="true" style={{ height: paddingTop }}>
          <td colSpan={columnCount} aria-hidden="true" />
        </tr>
      ) : undefined}
      {items.flatMap((item) => {
        const row = rows[item.index];
        return row === undefined
          ? []
          : [
              <tr
                key={row.id}
                ref={virtualizer.measureElement}
                data-index={item.index}
                className={cn(
                  "border-b border-border/50 last:border-0",
                  isDimmed(row.original) && "text-muted-foreground",
                )}
              >
                {row.getAllCells().map((cell) => (
                  <td key={cell.id} className={cn("px-2 py-1", COLUMN_CLASSES[cell.column.id])}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>,
            ];
      })}
      {paddingBottom > 0 ? (
        <tr aria-hidden="true" style={{ height: paddingBottom }}>
          <td colSpan={columnCount} aria-hidden="true" />
        </tr>
      ) : undefined}
    </tbody>
  );
}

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

function DateCell<TRow extends TransactionRow>({ row }: { row: TableRow<TRow> }) {
  const onShowTransactions = use(ShowTransactionsContext);
  const { date } = row.original.transaction;
  return (
    <button
      type="button"
      className={LINK_CLASS}
      title={`Show all transactions on ${formatIsoDate(date)}`}
      onClick={() => {
        onShowTransactions({ date });
      }}
    >
      {formatIsoDate(date)}
    </button>
  );
}

function DescriptionCell<TRow extends TransactionRow>({ row }: { row: TableRow<TRow> }) {
  const onShowTransactions = use(ShowTransactionsContext);
  const { description } = row.original.transaction;
  return (
    <button
      type="button"
      className={LINK_CLASS}
      title={`Search Transactions for “${description}”`}
      onClick={() => {
        onShowTransactions({ search: SearchQuerySchema.parse(description) });
      }}
    >
      {description}
    </button>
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
          aria-label="Select all matching transactions"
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
      cell: DateCell,
    }),
    helper.accessor((row) => row.transaction.description, {
      id: "description",
      header: "Description",
      cell: DescriptionCell,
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
  onShowTransactions,
  isDimmed = neverDimmed,
  initialSearch = SearchQuerySchema.parse(""),
  date,
}: {
  rows: readonly TRow[];
  columns: readonly ColumnDef<Features, TRow, unknown>[];
  emptyText: string;
  onShowTransactions: (filter: TransactionFilter) => void;
  isDimmed?: (row: TRow) => boolean;
  initialSearch?: SearchQuery | undefined;
  date?: IsoDate | undefined;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const [search, setSearch] = useState(initialSearch);
  const searchRef = useRef<HTMLInputElement>(null);
  const bulkMoveRef = useRef<HTMLInputElement>(null);
  const isMobile = useIsMobile();

  useHotkey(SEARCH_HOTKEY, () => {
    searchRef.current?.focus();
  });

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const shownRows = rows.filter(
    ({ transaction, account }) =>
      (date === undefined || transaction.date === date) &&
      transactionMatchesSearch(
        transaction,
        {
          account,
          category:
            transaction.categoryId === null ? undefined : categoryById.get(transaction.categoryId),
        },
        search,
      ),
  );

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
        <div className="flex flex-wrap items-center gap-2">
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
          {date === undefined ? undefined : (
            <HotkeyButton
              hotkey={CLEAR_DATE_HOTKEY}
              size="sm"
              variant="outline"
              aria-label={`Clear filter: on ${formatIsoDate(date)}`}
              onClick={() => {
                onShowTransactions({ search });
              }}
            >
              On {formatIsoDate(date)} ✕
            </HotkeyButton>
          )}
        </div>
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
        <ShowTransactionsContext value={onShowTransactions}>
          {shownRows.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">{emptyText}</p>
          ) : (
            <table className="w-full table-fixed border-collapse text-sm tabular-nums">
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
              <VirtualRows
                rows={table.getRowModel().rows}
                columnCount={columns.length}
                isDimmed={isDimmed}
              />
            </table>
          )}
        </ShowTransactionsContext>
      </div>
      <p className="text-xs text-muted-foreground">{shownRows.length} transactions</p>
    </div>
  );
}
