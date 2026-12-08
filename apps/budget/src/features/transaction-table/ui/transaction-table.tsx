import { useFormatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import {
  columnFacetingFeature,
  columnFilteringFeature,
  createColumnHelper,
  createFacetedRowModel,
  createFacetedUniqueValues,
  createFilteredRowModel,
  createSortedRowModel,
  flexRender,
  functionalUpdate,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import type { ColumnDef, Header, Row } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Virtualizer } from "@tanstack/react-virtual";
import { Button, HotkeyButton, Input, Kbd, cn, formatDkk, useIsMobile } from "@web-monorepo/ui-lib";
import { ArrowDown, ArrowUp, ArrowUpDown, X } from "lucide-react";
import { createContext, use, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";

import {
  CategorySelect,
  OwnerTag,
  SearchQuerySchema,
  TransactionNoteSchema,
  groupByParent,
  recategorizeTransactions,
  setTransactionNote,
  transactionMatchesSearch,
  useBudgetCollections,
  useCategories,
  useToday,
} from "../../../entities/budget/index.ts";
import type { Account, AccountId, Category, Transaction } from "../../../entities/budget/index.ts";
import { formatIsoDate } from "../../../shared/lib/date.ts";
import {
  AmountFilterSchema,
  CategoryFilterValueSchema,
  DateRangeSchema,
  UNCATEGORIZED,
  clearFilters,
  columnFiltersToView,
  matchesAmount,
  matchesDateRange,
  sortingToView,
  viewToColumnFilters,
  viewToSorting,
} from "../model/view.ts";
import type {
  AmountFilter,
  CategoryFilterValue,
  DateRange,
  TransactionView,
} from "../model/view.ts";
import {
  AmountRangeFilter,
  ColumnFilterButton,
  DateRangeFilter,
  OptionsFilter,
} from "./column-filters.tsx";
import type { FilterOption } from "./column-filters.tsx";

const ESTIMATED_ROW_HEIGHT = 37;
const OVERSCAN_ROWS = 10;
const SEARCH_HOTKEY = "/";
const BULK_MOVE_HOTKEY = "M";
const CLEAR_FILTERS_HOTKEY = "X";
const NEXT_SORT_HOTKEY = "S";
const REVERSE_SORT_HOTKEY = "Shift+S";
const FILTER_HOTKEYS: Partial<Record<string, HotkeyChord>> = {
  date: "Shift+D",
  account: "Shift+A",
  amount: "Shift+M",
  category: "Shift+C",
};

export type TransactionRow = {
  transaction: Transaction;
  account: Account;
  category: Category | undefined;
  amount: number;
};

export type TransactionFilter = TransactionView;
export type TransactionViewChange = (
  view: TransactionView,
  options?: { replace?: boolean },
) => void;

const ShowTransactionsContext = createContext<(filter: TransactionFilter) => void>(() => {});

function neverDimmed() {
  return false;
}

const LINK_CLASS = "cursor-pointer text-left underline-offset-4 hover:underline";

const features = tableFeatures({
  rowSelectionFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  columnFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  columnFacetingFeature,
  facetedRowModel: createFacetedRowModel(),
  facetedUniqueValues: createFacetedUniqueValues(),
});
type Features = typeof features;
export type TableRow<TRow extends TransactionRow> = Row<Features, TRow>;

export function transactionColumnHelper<TRow extends TransactionRow>() {
  return createColumnHelper<Features, TRow>();
}

const COLUMN_CLASSES: Partial<Record<string, string>> = {
  select: "w-8",
  date: "w-32 whitespace-nowrap text-muted-foreground",
  description: "w-64",
  account: "w-52 truncate whitespace-nowrap text-muted-foreground",
  amount: "w-32 text-right whitespace-nowrap",
  suggestion: "w-56",
  category: "w-56",
  note: "w-48",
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

function NoteCell<TRow extends TransactionRow>({ row }: { row: TableRow<TRow> }) {
  const collections = useBudgetCollections();
  const { transaction } = row.original;
  return (
    <Input
      key={transaction.note}
      size="sm"
      aria-label={`Note for ${transaction.description}`}
      placeholder="Add note"
      title={transaction.note}
      defaultValue={transaction.note}
      onBlur={(event) => {
        setTransactionNote({
          collections,
          transaction,
          note: TransactionNoteSchema.parse(event.currentTarget.value),
        });
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }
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
        onShowTransactions({ from: date, to: date });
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
        onShowTransactions({ q: SearchQuerySchema.parse(description) });
      }}
    >
      {description}
    </button>
  );
}

function compareText(a: string, b: string) {
  return a.localeCompare(b, "da-DK");
}

function compareNotes(a: string, b: string) {
  if (a === "" || b === "") {
    return Number(a === "") - Number(b === "");
  }
  return compareText(a, b);
}

function compareCategories(a: Category | undefined, b: Category | undefined) {
  if (a === undefined || b === undefined) {
    return Number(a === undefined) - Number(b === undefined);
  }
  return compareText(a.name, b.name);
}

function SortButton<TRow extends TransactionRow>({
  header,
  sorted,
}: {
  header: Header<Features, TRow, unknown>;
  sorted: false | "asc" | "desc";
}) {
  const label = flexRender(header.column.columnDef.header, header.getContext());
  if (!header.column.getCanSort()) {
    return label;
  }
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <button
      type="button"
      className={cn(
        "inline-flex cursor-pointer items-center gap-1 hover:text-foreground",
        header.column.id === "amount" && "flex-row-reverse",
        sorted !== false && "text-foreground",
      )}
      onClick={header.column.getToggleSortingHandler()}
    >
      {label}
      <Icon aria-hidden="true" className={cn("size-3", sorted === false && "opacity-40")} />
    </button>
  );
}

function ariaSort(sorted: false | "asc" | "desc") {
  if (sorted === false) {
    return;
  }
  return sorted === "asc" ? "ascending" : "descending";
}

function cycle<T>(values: readonly T[], current: T) {
  return values[(values.indexOf(current) + 1) % values.length] ?? current;
}

function summarizeNames(names: readonly string[]) {
  return names.length <= 2 ? names.join(", ") : `${names[0] ?? ""} +${names.length - 1}`;
}

function summarizeDates({ from, to }: DateRange) {
  if (from !== undefined && from === to) {
    return `On ${formatIsoDate(from)}`;
  }
  if (from !== undefined && to !== undefined) {
    return `${formatIsoDate(from)} – ${formatIsoDate(to)}`;
  }
  if (from !== undefined) {
    return `From ${formatIsoDate(from)}`;
  }
  return to === undefined ? "" : `Until ${formatIsoDate(to)}`;
}

function summarizeRange(min: number | undefined, max: number | undefined) {
  if (min === undefined) {
    return max === undefined ? undefined : `≤ ${formatDkk(max)}`;
  }
  return max === undefined ? `≥ ${formatDkk(min)}` : `${formatDkk(min)}–${formatDkk(max)}`;
}

function summarizeAmount({ dir, min, max }: AmountFilter) {
  const direction = dir === undefined ? undefined : dir === "out" ? "Money out" : "Money in";
  return [direction, summarizeRange(min, max)].filter((part) => part !== undefined).join(", ");
}

export function transactionColumns<TRow extends TransactionRow>(
  beforeCategory: readonly ColumnDef<Features, TRow, unknown>[] = [],
) {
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
      sortDescFirst: true,
      sortFn: (a, b) => compareText(a.original.transaction.date, b.original.transaction.date),
      filterFn: (row, _columnId, range: unknown) =>
        matchesDateRange(row.original.transaction.date, DateRangeSchema.parse(range)),
    }),
    helper.accessor((row) => row.transaction.description, {
      id: "description",
      header: "Description",
      cell: DescriptionCell,
      sortFn: (a, b) =>
        compareText(a.original.transaction.description, b.original.transaction.description),
    }),
    helper.accessor((row) => row.account.id, {
      id: "account",
      header: "Account",
      cell: ({ row }) => (
        <>
          {row.original.account.name} <OwnerTag owner={row.original.account.owner} />
        </>
      ),
      sortFn: (a, b) => compareText(a.original.account.name, b.original.account.name),
      filterFn: (row, _columnId, accountIds: unknown) =>
        Array.isArray(accountIds) && accountIds.includes(row.original.account.id),
    }),
    helper.accessor((row) => -row.amount, {
      id: "amount",
      header: "Amount",
      cell: (info) => (
        <span className={cn(info.getValue() > 0 && "text-success-foreground")}>
          {formatDkk(info.getValue())}
        </span>
      ),
      sortFn: (a, b) => b.original.amount - a.original.amount,
      sortDescFirst: false,
      filterFn: (row, _columnId, filter: unknown) =>
        matchesAmount(row.original.amount, AmountFilterSchema.parse(filter)),
    }),
    ...beforeCategory,
    helper.accessor((row) => row.transaction.categoryId ?? UNCATEGORIZED, {
      id: "category",
      header: "Category",
      cell: CategoryCell,
      sortFn: (a, b) => compareCategories(a.original.category, b.original.category),
      filterFn: (row, columnId, categoryIds: unknown) =>
        Array.isArray(categoryIds) && categoryIds.includes(row.getValue(columnId)),
    }),
    helper.accessor((row) => row.transaction.note, {
      id: "note",
      header: "Note",
      cell: NoteCell,
      sortFn: (a, b) => compareNotes(a.original.transaction.note, b.original.transaction.note),
    }),
  ]);
}

export function TransactionTable<TRow extends TransactionRow>({
  rows,
  columns,
  emptyText,
  view,
  onViewChange,
  onShowTransactions,
  isDimmed = neverDimmed,
}: {
  rows: readonly TRow[];
  columns: readonly ColumnDef<Features, TRow, unknown>[];
  emptyText: string;
  view: TransactionView;
  onViewChange: TransactionViewChange;
  onShowTransactions: (filter: TransactionFilter) => void;
  isDimmed?: (row: TRow) => boolean;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const [search, setSearch] = useState(view.q ?? SearchQuerySchema.parse(""));
  const [syncedSearch, setSyncedSearch] = useState(view.q);
  if (view.q !== syncedSearch) {
    setSyncedSearch(view.q);
    setSearch(view.q ?? SearchQuerySchema.parse(""));
  }
  const searchRef = useRef<HTMLInputElement>(null);
  const bulkMoveRef = useRef<HTMLInputElement>(null);
  const dateFromRef = useRef<HTMLInputElement>(null);
  const isMobile = useIsMobile();
  const formatForDisplay = useFormatForDisplay();

  useHotkey(SEARCH_HOTKEY, () => {
    searchRef.current?.focus();
  });

  const shownRows = rows.filter(({ transaction, account, category }) =>
    transactionMatchesSearch(transaction, { account, category }, search),
  );

  const columnFilters = viewToColumnFilters(view);
  const sorting = viewToSorting(view);
  const table = useTable({
    features,
    columns,
    data: shownRows,
    getRowId: (row) => row.transaction.id,
    state: { columnFilters, sorting },
    onColumnFiltersChange: (updater) => {
      onViewChange(columnFiltersToView(functionalUpdate(updater, columnFilters), view));
    },
    onSortingChange: (updater) => {
      onViewChange(sortingToView(functionalUpdate(updater, sorting), view));
    },
    enableSortingRemoval: false,
  });
  const visibleRows = table.getRowModel().rows;
  const selectedRows = table
    .getFilteredSelectedRowModel()
    .rows.map((row) => row.original.transaction);
  const selectedCategoryIds = new Set(selectedRows.map((transaction) => transaction.categoryId));
  const sharedCategoryId =
    selectedCategoryIds.size === 1 ? (selectedRows[0]?.categoryId ?? null) : null;

  const sortableColumns = table.getAllLeafColumns().filter((column) => column.getCanSort());
  const sortedColumn = sortableColumns.find((column) => column.getIsSorted() !== false);
  useHotkey(NEXT_SORT_HOTKEY, () => {
    const next = cycle(sortableColumns, sortedColumn ?? sortableColumns[0]);
    next?.toggleSorting(next.getFirstSortDir() === "desc");
  });
  useHotkey(REVERSE_SORT_HOTKEY, () => {
    sortedColumn?.toggleSorting(sortedColumn.getIsSorted() === "asc");
  });

  useHotkey(
    BULK_MOVE_HOTKEY,
    () => {
      bulkMoveRef.current?.focus();
    },
    { enabled: selectedRows.length > 0 },
  );

  const accountFacets = table.getColumn("account")?.getFacetedUniqueValues() ?? new Map();
  const categoryFacets = table.getColumn("category")?.getFacetedUniqueValues() ?? new Map();
  const accountsById = new Map(shownRows.map(({ account }) => [account.id, account]));
  const accountOptions: FilterOption<AccountId>[] = [...accountsById.values()]
    .toSorted((a, b) => compareText(a.name, b.name))
    .map((account) => ({
      value: account.id,
      label: account.name,
      count: accountFacets.get(account.id) ?? 0,
    }));
  const categoryOptions: FilterOption<CategoryFilterValue>[] = [
    ...(categoryFacets.has(UNCATEGORIZED)
      ? [
          {
            value: CategoryFilterValueSchema.parse(UNCATEGORIZED),
            label: "Uncategorized",
            count: categoryFacets.get(UNCATEGORIZED) ?? 0,
          },
        ]
      : []),
    ...groupByParent(categories).flatMap((group) =>
      group.categories
        .filter((category) => categoryFacets.has(category.id))
        .map((category) => ({
          value: CategoryFilterValueSchema.parse(category.id),
          label: category.name,
          count: categoryFacets.get(category.id) ?? 0,
          group: group.parent,
        })),
    ),
  ];
  const categoryName = new Map(categoryOptions.map((option) => [option.value, option.label]));

  const today = useToday();
  const dateRange = DateRangeSchema.parse(view);
  const amountFilter = AmountFilterSchema.parse(view);
  const setView = (patch: TransactionView) => {
    onViewChange({ ...view, ...patch });
  };

  const activeFilters = [
    dateRange.from === undefined && dateRange.to === undefined
      ? undefined
      : { id: "date", label: summarizeDates(dateRange), clear: { from: undefined, to: undefined } },
    view.accounts === undefined
      ? undefined
      : {
          id: "account",
          label: summarizeNames(view.accounts.map((id) => accountsById.get(id)?.name ?? id)),
          clear: { accounts: undefined },
        },
    view.categories === undefined
      ? undefined
      : {
          id: "category",
          label: summarizeNames(view.categories.map((id) => categoryName.get(id) ?? id)),
          clear: { categories: undefined },
        },
    amountFilter.dir === undefined &&
    amountFilter.min === undefined &&
    amountFilter.max === undefined
      ? undefined
      : {
          id: "amount",
          label: summarizeAmount(amountFilter),
          clear: { dir: undefined, min: undefined, max: undefined },
        },
  ].filter((filter) => filter !== undefined);

  const dates = rows.map(({ transaction }) => transaction.date).toSorted();
  const dateBounds = { from: dates[0], to: dates.at(-1) };

  const filterEditors: Partial<
    Record<
      string,
      {
        isActive: boolean;
        editor: ReactNode;
        initialFocus?: RefObject<HTMLElement | null>;
        popupClassName?: string;
      }
    >
  > = {
    date: {
      isActive: activeFilters.some((filter) => filter.id === "date"),
      editor: (
        <DateRangeFilter
          value={dateRange}
          bounds={dateBounds}
          today={today}
          fromRef={dateFromRef}
          onChange={setView}
        />
      ),
      initialFocus: dateFromRef,
      popupClassName: "w-80",
    },
    account: {
      isActive: view.accounts !== undefined,
      editor: (
        <OptionsFilter
          options={accountOptions}
          selected={view.accounts ?? []}
          onChange={(accounts) => {
            setView({ accounts });
          }}
        />
      ),
    },
    amount: {
      isActive: activeFilters.some((filter) => filter.id === "amount"),
      editor: <AmountRangeFilter value={amountFilter} onChange={setView} />,
    },
    category: {
      isActive: view.categories !== undefined,
      editor: (
        <OptionsFilter
          options={categoryOptions}
          selected={view.categories ?? []}
          onChange={(selected) => {
            setView({ categories: selected });
          }}
        />
      ),
    },
  };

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
                const next = SearchQuerySchema.parse(event.currentTarget.value);
                const q = next.trim() === "" ? undefined : next;
                setSearch(next);
                onViewChange({ ...view, q }, { replace: true });
              }}
            />
            {isMobile ? undefined : (
              <Kbd aria-hidden="true" className="pointer-events-none absolute right-2">
                {SEARCH_HOTKEY}
              </Kbd>
            )}
          </label>
          {activeFilters.map((filter) => (
            <Button
              key={filter.id}
              size="sm"
              variant="outline"
              aria-label={`Clear filter: ${filter.label}`}
              onClick={() => {
                setView(filter.clear);
              }}
            >
              {filter.label}
              <X aria-hidden="true" />
            </Button>
          ))}
          {activeFilters.length === 0 ? undefined : (
            <HotkeyButton
              hotkey={CLEAR_FILTERS_HOTKEY}
              size="sm"
              variant="ghost"
              onClick={() => {
                onViewChange(clearFilters(view));
              }}
            >
              Clear filters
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
          {isMobile ? undefined : (
            <Kbd aria-hidden="true">{formatForDisplay(BULK_MOVE_HOTKEY)}</Kbd>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card p-2">
        <ShowTransactionsContext value={onShowTransactions}>
          {shownRows.length === 0 && activeFilters.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">{emptyText}</p>
          ) : (
            <table className="w-full table-fixed border-collapse text-sm tabular-nums">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr
                    key={headerGroup.id}
                    className="border-b text-left text-xs text-muted-foreground"
                  >
                    {headerGroup.headers.map((header) => {
                      const filter = filterEditors[header.column.id];
                      const hotkey = FILTER_HOTKEYS[header.column.id];
                      return (
                        <th
                          key={header.id}
                          aria-sort={ariaSort(header.column.getIsSorted())}
                          className={cn(
                            "px-2 py-1.5 font-medium",
                            COLUMN_CLASSES[header.column.id],
                          )}
                        >
                          <span
                            className={cn(
                              "inline-flex items-center gap-1",
                              header.column.id === "amount" && "flex-row-reverse",
                            )}
                          >
                            <SortButton header={header} sorted={header.column.getIsSorted()} />
                            {filter === undefined || hotkey === undefined ? undefined : (
                              <ColumnFilterButton
                                label={header.column.id}
                                hotkey={hotkey}
                                isActive={filter.isActive}
                                initialFocus={filter.initialFocus}
                                popupClassName={filter.popupClassName}
                              >
                                {filter.editor}
                              </ColumnFilterButton>
                            )}
                          </span>
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              {visibleRows.length === 0 ? (
                <tbody>
                  <tr>
                    <td colSpan={columns.length} className="p-4 text-muted-foreground">
                      No transactions match the filters.
                    </td>
                  </tr>
                </tbody>
              ) : (
                <VirtualRows rows={visibleRows} columnCount={columns.length} isDimmed={isDimmed} />
              )}
            </table>
          )}
        </ShowTransactionsContext>
      </div>
      <p className="text-xs text-muted-foreground">
        {visibleRows.length === shownRows.length
          ? `${shownRows.length} transactions`
          : `${visibleRows.length} of ${shownRows.length} transactions`}
      </p>
    </div>
  );
}
