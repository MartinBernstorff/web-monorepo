import { functionalUpdate, useTable } from "@tanstack/react-table";
import {
  Badge,
  DataTable,
  DataTableToolbar,
  HotkeyButton,
  MoneyField,
  OptionsFilter,
  SelectCombobox,
  cn,
  compareText,
  dataTableColumnHelper,
  dataTableFeatures,
  formatDkk,
  formatDkkSigned,
  summarizeNames,
  useSearchText,
} from "@web-monorepo/ui-lib";
import type { ColumnFilter, ColumnLayout, DataTableRow, FilterOption } from "@web-monorepo/ui-lib";
import type { KeyboardEvent } from "react";
import { createContext, use, useState } from "react";

import {
  BUDGETABLE_TYPES,
  BudgetableTypeSchema,
  CATEGORY_TYPE_LABELS,
  DkkSchema,
  HORIZONS,
  HorizonSchema,
  OWNER_LABELS,
  OwnerTag,
  SearchQuerySchema,
  VarianceText,
  budgetFlows,
  inputsById,
  invalidLineCount,
  jointTransferAmounts,
  peopleInScope,
  setCategoryBudget,
  setCategoryHorizon,
  setCategoryType,
  useBudgetCollections,
  useBudgetLines,
  useCategories,
  useInputs,
  useJointTransfers,
  useToday,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type {
  BudgetableType,
  Category,
  CategoryId,
  Horizon,
  ParentGroup,
  Person,
  Scope,
} from "../../../entities/budget/index.ts";
import type {
  TransactionFilter,
  TransactionView,
  TransactionViewChange,
} from "../../../features/transaction-table/index.ts";
import { CategoryDetailDialog } from "../../../widgets/category-detail/index.ts";
import type { ChartView, ChartViewChange } from "../../../widgets/category-detail/index.ts";
import { budgetRowMatchesSearch, buildBudgetRows } from "../model/budget-rows.ts";
import type { BudgetRow } from "../model/budget-rows.ts";
import {
  clearFilters,
  columnFiltersToView,
  sortingToView,
  viewToColumnFilters,
  viewToSorting,
} from "../model/view.ts";
import type { BudgetView, BudgetViewChange } from "../model/view.ts";
import { AddCategoryDialog } from "./add-category-dialog.tsx";
import { EditGroupsDialog } from "./edit-groups-dialog.tsx";
import { SummaryOperator, SummaryValue } from "./summary-value.tsx";

const SHOW_ARCHIVED_HOTKEY = "A";
const ADD_CATEGORY_HOTKEY = "N";
const EDIT_GROUPS_HOTKEY = "E";

const FILTER_HOTKEYS = {
  group: "Shift+G",
  type: "Shift+T",
  horizon: "Shift+H",
} as const;

const SHORT_TYPE_LABELS = {
  income: "Income",
  fixed: "Fixed",
  variable: "Variable",
  saving: "Savings",
  debt: "Debt paydown",
} as const satisfies Record<BudgetableType, string>;

const COLUMN_LAYOUT: Partial<Record<string, ColumnLayout>> = {
  group: { className: "text-muted-foreground" },
  martin: { alignEnd: true },
  vibeke: { alignEnd: true },
  total: { alignEnd: true },
  actual: { alignEnd: true },
};

const OpenCategoryContext = createContext<(categoryId: CategoryId) => void>(() => {});
const InvalidLineCountsContext = createContext<ReadonlyMap<CategoryId, number>>(new Map());

function focusNextBudgetField(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter") {
    return;
  }
  const fields = [
    ...(event.currentTarget
      .closest("table")
      ?.querySelectorAll<HTMLInputElement>("input[data-budget-field]") ?? []),
  ];
  fields[fields.indexOf(event.currentTarget) + 1]?.focus();
}

function includesValue(row: DataTableRow<BudgetRow>, columnId: string, selected: unknown) {
  return Array.isArray(selected) && selected.includes(row.getValue(columnId));
}

function CategoryCell({ row }: { row: DataTableRow<BudgetRow> }) {
  const onOpenCategory = use(OpenCategoryContext);
  const { category } = row.original;
  return (
    <>
      <button
        type="button"
        className="cursor-pointer rounded-sm text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => {
          onOpenCategory(category.id);
        }}
      >
        {category.name}
      </button>
      {category.archived ? (
        <Badge variant="outline" className="ml-1.5">
          Archived
        </Badge>
      ) : undefined}
      {category.derivedSplit === null ? undefined : <DerivedBadges category={category} />}
    </>
  );
}

function DerivedBadges({ category }: { category: Category }) {
  const invalid = use(InvalidLineCountsContext).get(category.id) ?? 0;
  return (
    <>
      <Badge variant="info" className="ml-1.5">
        Derived
      </Badge>
      {invalid === 0 ? undefined : (
        <Badge variant="warning" className="ml-1.5">
          {invalid} invalid {invalid === 1 ? "line" : "lines"}
        </Badge>
      )}
    </>
  );
}

function TypeCell({ row }: { row: DataTableRow<BudgetRow> }) {
  const collections = useBudgetCollections();
  const { category } = row.original;
  return (
    <SelectCombobox
      size="sm"
      variant="ghost"
      className="min-w-28"
      aria-label={`Type of ${category.name}`}
      options={BUDGETABLE_TYPES.map((type) => ({ value: type, label: SHORT_TYPE_LABELS[type] }))}
      value={category.type}
      onValueChange={(type) => {
        setCategoryType({ collections, category, type: BudgetableTypeSchema.parse(type) });
      }}
    />
  );
}

function HorizonCell({ row }: { row: DataTableRow<BudgetRow> }) {
  const collections = useBudgetCollections();
  const { category } = row.original;
  return (
    <SelectCombobox
      size="sm"
      variant="ghost"
      className="min-w-28"
      aria-label={`Horizon for ${category.name}`}
      options={HorizonSchema.options.map((horizon) => ({
        value: horizon,
        label: HORIZONS[horizon].label,
      }))}
      value={category.horizon}
      onValueChange={(horizon) => {
        setCategoryHorizon({ collections, category, horizon });
      }}
    />
  );
}

function BudgetCell({ row, person }: { row: DataTableRow<BudgetRow>; person: Person }) {
  const collections = useBudgetCollections();
  const { category } = row.original;
  if (category.derivedSplit !== null) {
    return (
      <span
        className="inline-block w-20 px-2 text-right"
        aria-label={`${OWNER_LABELS[person]} budget for ${category.name}`}
      >
        {formatDkk(category.budgets[person])}
      </span>
    );
  }
  return (
    <MoneyField
      size="sm"
      className="w-20"
      data-budget-field=""
      aria-label={`${OWNER_LABELS[person]} budget for ${category.name}`}
      value={category.budgets[person]}
      onValueChange={(next) => {
        setCategoryBudget({ collections, category, owner: person, budget: DkkSchema.parse(next) });
      }}
      onKeyDown={focusNextBudgetField}
    />
  );
}

function budgetColumns(people: readonly Person[]) {
  const helper = dataTableColumnHelper<BudgetRow>();
  return helper.columns([
    helper.accessor((row) => row.category.name, {
      id: "category",
      header: "Category",
      cell: CategoryCell,
      sortFn: (a, b) => compareText(a.original.category.name, b.original.category.name),
    }),
    helper.accessor((row) => row.category.parent, {
      id: "group",
      header: "Group",
      sortFn: (a, b) => compareText(a.original.category.parent, b.original.category.parent),
      filterFn: includesValue,
    }),
    helper.accessor((row) => row.category.type, {
      id: "type",
      header: "Type",
      cell: TypeCell,
      sortFn: (a, b) =>
        BUDGETABLE_TYPES.indexOf(a.original.category.type) -
        BUDGETABLE_TYPES.indexOf(b.original.category.type),
      filterFn: includesValue,
    }),
    helper.accessor((row) => row.category.horizon, {
      id: "horizon",
      header: "Horizon",
      cell: HorizonCell,
      sortFn: (a, b) =>
        HorizonSchema.options.indexOf(a.original.category.horizon) -
        HorizonSchema.options.indexOf(b.original.category.horizon),
      filterFn: includesValue,
    }),
    ...people.map((person) =>
      helper.accessor((row) => row.category.budgets[person], {
        id: person,
        header: () => (
          <>
            <OwnerTag owner={person} />
            <span className="sr-only"> budget / mth</span>
          </>
        ),
        cell: ({ row }) => <BudgetCell row={row} person={person} />,
        sortDescFirst: true,
      }),
    ),
    helper.accessor((row) => row.budget, {
      id: "total",
      header: "Total / mth",
      cell: (info) => formatDkk(info.getValue()),
      sortDescFirst: true,
    }),
    helper.accessor((row) => row.actual, {
      id: "actual",
      header: "Actual / mth",
      cell: (info) => formatDkk(info.getValue()),
      sortDescFirst: true,
    }),
    helper.accessor((row) => row.badness, {
      id: "variance",
      header: "vs. budget",
      cell: ({ row }) => (
        <VarianceText
          actual={row.original.actual}
          budget={row.original.budget}
          badness={row.original.badness}
          compact
        />
      ),
      sortDescFirst: true,
    }),
  ]);
}

const COLUMNS_BY_SCOPE = {
  all: budgetColumns(peopleInScope("all")),
  martin: budgetColumns(peopleInScope("martin")),
  vibeke: budgetColumns(peopleInScope("vibeke")),
} satisfies Record<Scope, unknown>;

function facetOptions<Value extends string>(
  facets: Map<unknown, number>,
  values: readonly Value[],
  label: (value: Value) => string,
): FilterOption<Value>[] {
  return values
    .filter((value) => facets.has(value))
    .map((value) => ({ value, label: label(value), count: facets.get(value) ?? 0 }));
}

export function BudgetPage({
  scope,
  view,
  onViewChange,
  onShowTransactions,
  detailCategoryId,
  onDetailCategoryChange,
  detailTableView,
  onDetailTableViewChange,
  detailChartView,
  onDetailChartViewChange,
}: {
  scope: Scope;
  view: BudgetView;
  onViewChange: BudgetViewChange;
  onShowTransactions: (filter: TransactionFilter) => void;
  detailCategoryId: CategoryId | undefined;
  onDetailCategoryChange: (categoryId?: CategoryId) => void;
  detailTableView: TransactionView;
  onDetailTableViewChange: TransactionViewChange;
  detailChartView: ChartView;
  onDetailChartViewChange: ChartViewChange;
}) {
  const categories = useCategories();
  const budgetLines = useBudgetLines();
  const inputs = inputsById(useInputs());
  const invalidLineCounts = new Map(
    categories
      .filter((category) => category.derivedSplit !== null)
      .map((category) => [category.id, invalidLineCount(category.id, budgetLines, inputs)]),
  );
  const transactions = useTransactions();
  const today = useToday();
  const [search, setSearch] = useSearchText(view.q);
  const [showArchived, setShowArchived] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isEditingGroups, setIsEditingGroups] = useState(false);

  const jointTransfers = jointTransferAmounts(useJointTransfers());
  const planned = budgetFlows({ categories, scope, jointTransfers });
  const rows = buildBudgetRows({ categories, transactions, scope, today, showArchived });
  const shownRows = rows.filter((row) =>
    budgetRowMatchesSearch(row, SearchQuerySchema.parse(search)),
  );

  const columnFilters = viewToColumnFilters(view);
  const sorting = viewToSorting(view);
  const table = useTable({
    features: dataTableFeatures,
    columns: COLUMNS_BY_SCOPE[scope],
    data: shownRows,
    getRowId: (row) => row.category.id,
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

  const facets = (columnId: string) =>
    table.getColumn(columnId)?.getFacetedUniqueValues() ?? new Map<unknown, number>();
  const parentGroups = [...new Set(categories.map((category) => category.parent))];
  const groupOptions = facetOptions<ParentGroup>(facets("group"), parentGroups, (group) => group);
  const typeOptions = facetOptions<BudgetableType>(
    facets("type"),
    BUDGETABLE_TYPES,
    (type) => CATEGORY_TYPE_LABELS[type],
  );
  const horizonOptions = facetOptions<Horizon>(
    facets("horizon"),
    HorizonSchema.options,
    (horizon) => HORIZONS[horizon].label,
  );

  const setView = (patch: BudgetView) => {
    onViewChange({ ...view, ...patch });
  };
  const filters: Partial<Record<string, ColumnFilter>> = {
    group: {
      label: "Group",
      hotkey: FILTER_HOTKEYS.group,
      isActive: view.groups !== undefined,
      editor: (
        <OptionsFilter
          options={groupOptions}
          selected={view.groups ?? []}
          onChange={(groups) => {
            setView({ groups });
          }}
        />
      ),
    },
    type: {
      label: "Type",
      hotkey: FILTER_HOTKEYS.type,
      isActive: view.types !== undefined,
      editor: (
        <OptionsFilter
          options={typeOptions}
          selected={view.types ?? []}
          onChange={(types) => {
            setView({ types });
          }}
        />
      ),
    },
    horizon: {
      label: "Horizon",
      hotkey: FILTER_HOTKEYS.horizon,
      isActive: view.horizons !== undefined,
      editor: (
        <OptionsFilter
          options={horizonOptions}
          selected={view.horizons ?? []}
          onChange={(horizons) => {
            setView({ horizons });
          }}
        />
      ),
    },
  };
  const activeFilters = [
    view.groups === undefined
      ? undefined
      : { id: "group", label: summarizeNames(view.groups), clear: { groups: undefined } },
    view.types === undefined
      ? undefined
      : {
          id: "type",
          label: summarizeNames(view.types.map((type) => CATEGORY_TYPE_LABELS[type])),
          clear: { types: undefined },
        },
    view.horizons === undefined
      ? undefined
      : {
          id: "horizon",
          label: summarizeNames(view.horizons.map((horizon) => HORIZONS[horizon].label)),
          clear: { horizons: undefined },
        },
  ].flatMap((filter) =>
    filter === undefined
      ? []
      : [
          {
            id: filter.id,
            label: filter.label,
            onClear: () => {
              setView(filter.clear);
            },
          },
        ],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <section
        aria-label="Budgeted month"
        className="flex flex-wrap items-center rounded-xl border bg-card"
      >
        <SummaryValue label={scope === "all" ? "Income" : "Income + transfers in"}>
          {formatDkk(planned.income + planned.transfersIn)}
        </SummaryValue>
        <SummaryOperator>−</SummaryOperator>
        <SummaryValue label="Consumption">{formatDkk(planned.consumption)}</SummaryValue>
        <SummaryOperator>−</SummaryOperator>
        <SummaryValue label="Savings + debt paydown">
          {formatDkk(planned.netWorthChange)}
        </SummaryValue>
        <SummaryOperator>=</SummaryOperator>
        <SummaryValue label="Budgeted cashflow / mth">
          <span className={cn(planned.cashflow < 0 && "text-destructive-foreground")}>
            {formatDkkSigned(planned.cashflow)}
          </span>
        </SummaryValue>
      </section>

      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <DataTableToolbar
          searchLabel="Search categories"
          searchPlaceholder="Search category or group…"
          search={search}
          onSearchChange={(text) => {
            const q = SearchQuerySchema.parse(text);
            setSearch(q);
            onViewChange({ ...view, q: q.trim() === "" ? undefined : q }, { replace: true });
          }}
          activeFilters={activeFilters}
          onClearFilters={() => {
            onViewChange(clearFilters(view));
          }}
        >
          <div className="flex items-center gap-2">
            <HotkeyButton
              hotkey={SHOW_ARCHIVED_HOTKEY}
              size="sm"
              variant="ghost"
              aria-pressed={showArchived}
              onClick={() => {
                setShowArchived(!showArchived);
              }}
            >
              {showArchived ? "Hide archived" : "Show archived"}
            </HotkeyButton>
            <HotkeyButton
              hotkey={ADD_CATEGORY_HOTKEY}
              size="sm"
              variant="outline"
              onClick={() => {
                setIsAdding(true);
              }}
            >
              Add category
            </HotkeyButton>
            <HotkeyButton
              hotkey={EDIT_GROUPS_HOTKEY}
              size="sm"
              variant="outline"
              onClick={() => {
                setIsEditingGroups(true);
              }}
            >
              Edit groups
            </HotkeyButton>
          </div>
        </DataTableToolbar>
        <OpenCategoryContext value={onDetailCategoryChange}>
          <InvalidLineCountsContext value={invalidLineCounts}>
            <DataTable
              table={table}
              columnLayout={COLUMN_LAYOUT}
              filters={filters}
              fixedLayout={false}
              emptyText="No categories."
              noMatchText="No categories match the filters."
              isDimmed={(row) => row.category.archived}
            />
          </InvalidLineCountsContext>
        </OpenCategoryContext>
        <p className="text-xs text-muted-foreground">
          {visibleRows.length === rows.length
            ? `${rows.length} categories`
            : `${visibleRows.length} of ${rows.length} categories`}{" "}
          · Variance = actual − budget · <span className="text-destructive-foreground">red</span> is
          bad (overspent, or behind on income/savings) ·{" "}
          <span className="text-info-foreground">blue</span> is good
        </p>
      </div>
      <EditGroupsDialog
        open={isEditingGroups}
        onClose={() => {
          setIsEditingGroups(false);
        }}
      />
      <AddCategoryDialog
        open={isAdding}
        onClose={() => {
          setIsAdding(false);
        }}
        onAdded={(categoryId) => {
          setIsAdding(false);
          onDetailCategoryChange(categoryId);
        }}
      />
      <CategoryDetailDialog
        categoryId={detailCategoryId}
        categoryOrder={visibleRows.map((row) => row.original.category.id)}
        scope={scope}
        onOpenCategory={onDetailCategoryChange}
        onClose={() => {
          onDetailCategoryChange();
        }}
        onShowTransactions={onShowTransactions}
        tableView={detailTableView}
        onTableViewChange={onDetailTableViewChange}
        chartView={detailChartView}
        onChartViewChange={onDetailChartViewChange}
      />
    </div>
  );
}
