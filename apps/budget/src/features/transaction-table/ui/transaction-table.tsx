import { useFormatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import { functionalUpdate, useTable } from "@tanstack/react-table";
import { Kbd, cn, formatDkk, useIsMobile, Input } from "@web-monorepo/ui-lib";
import { createContext, use, useRef } from "react";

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
  DataTable,
  DataTableToolbar,
  OptionsFilter,
  compareText,
  dataTableColumnHelper,
  dataTableFeatures,
  summarizeNames,
  useSearchText,
} from "../../../shared/ui/data-table/index.ts";
import type {
  ColumnFilter,
  ColumnLayout,
  DataTableColumn,
  DataTableRow,
  FilterOption,
} from "../../../shared/ui/data-table/index.ts";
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
import { AmountRangeFilter, DateRangeFilter } from "./column-filters.tsx";

const BULK_MOVE_HOTKEY = "M";
const FILTER_HOTKEYS = {
  date: "Shift+D",
  account: "Shift+A",
  amount: "Shift+M",
  category: "Shift+C",
} as const satisfies Record<string, HotkeyChord>;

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

const LINK_CLASS = "cursor-pointer text-left underline-offset-4 hover:underline";

export type TableRow<TRow extends TransactionRow> = DataTableRow<TRow>;

export function transactionColumnHelper<TRow extends TransactionRow>() {
  return dataTableColumnHelper<TRow>();
}

const COLUMN_LAYOUT: Partial<Record<string, ColumnLayout>> = {
  select: { className: "w-8" },
  date: { className: "w-32 whitespace-nowrap text-muted-foreground" },
  description: { className: "w-64" },
  account: { className: "w-52 truncate whitespace-nowrap text-muted-foreground" },
  amount: { className: "w-32 whitespace-nowrap", alignEnd: true },
  suggestion: { className: "w-56" },
  category: { className: "w-56" },
  note: { className: "w-48" },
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
  beforeCategory: readonly DataTableColumn<TRow>[] = [],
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
  isDimmed,
}: {
  rows: readonly TRow[];
  columns: readonly DataTableColumn<TRow>[];
  emptyText: string;
  view: TransactionView;
  onViewChange: TransactionViewChange;
  onShowTransactions: (filter: TransactionFilter) => void;
  isDimmed?: (row: TRow) => boolean;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const [search, setSearch] = useSearchText(view.q);
  const bulkMoveRef = useRef<HTMLInputElement>(null);
  const dateFromRef = useRef<HTMLInputElement>(null);
  const today = useToday();
  const isMobile = useIsMobile();
  const formatForDisplay = useFormatForDisplay();

  const shownRows = rows.filter(({ transaction, account, category }) =>
    transactionMatchesSearch(transaction, { account, category }, SearchQuerySchema.parse(search)),
  );

  const columnFilters = viewToColumnFilters(view);
  const sorting = viewToSorting(view);
  const table = useTable({
    features: dataTableFeatures,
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

  const dateRange = DateRangeSchema.parse(view);
  const amountFilter = AmountFilterSchema.parse(view);
  const setView = (patch: TransactionView) => {
    onViewChange({ ...view, ...patch });
  };

  const activeFilters = [
    dateRange.from === undefined && dateRange.to === undefined
      ? undefined
      : {
          id: "date",
          label: summarizeDates(dateRange),
          clear: { from: undefined, to: undefined } as const,
        },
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

  const filters: Partial<Record<string, ColumnFilter>> = {
    date: {
      label: "Date",
      hotkey: FILTER_HOTKEYS.date,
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
      label: "Account",
      hotkey: FILTER_HOTKEYS.account,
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
      label: "Amount",
      hotkey: FILTER_HOTKEYS.amount,
      isActive: activeFilters.some((filter) => filter.id === "amount"),
      editor: <AmountRangeFilter value={amountFilter} onChange={setView} />,
    },
    category: {
      label: "Category",
      hotkey: FILTER_HOTKEYS.category,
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
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <DataTableToolbar
        searchLabel="Search transactions"
        searchPlaceholder="Search description, category or account…"
        search={search}
        onSearchChange={(text) => {
          const q = SearchQuerySchema.parse(text);
          setSearch(q);
          onViewChange({ ...view, q: q.trim() === "" ? undefined : q }, { replace: true });
        }}
        activeFilters={activeFilters.map((filter) => ({
          id: filter.id,
          label: filter.label,
          onClear: () => {
            setView(filter.clear);
          },
        }))}
        onClearFilters={() => {
          onViewChange(clearFilters(view));
        }}
      >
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
      </DataTableToolbar>

      <ShowTransactionsContext value={onShowTransactions}>
        <DataTable
          table={table}
          columnLayout={COLUMN_LAYOUT}
          filters={filters}
          emptyText={emptyText}
          noMatchText="No transactions match the filters."
          isDimmed={isDimmed}
        />
      </ShowTransactionsContext>
      <p className="text-xs text-muted-foreground">
        {visibleRows.length === shownRows.length
          ? `${shownRows.length} transactions`
          : `${visibleRows.length} of ${shownRows.length} transactions`}
      </p>
    </div>
  );
}
