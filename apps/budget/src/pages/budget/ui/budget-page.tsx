import { useHotkey } from "@tanstack/react-hotkeys";
import { functionalUpdate, useTable } from "@tanstack/react-table";
import {
  Badge,
  Button,
  DataTable,
  DataTableToolbar,
  HotkeyButton,
  Kbd,
  MoneyField,
  OptionsFilter,
  SegmentedControl,
  SelectCombobox,
  cn,
  compareText,
  dataTableColumnHelper,
  dataTableFeatures,
  formatDkk,
  formatDkkSigned,
  summarizeNames,
  useIsMobile,
  useSearchText,
} from "@web-monorepo/ui-lib";
import type {
  ColumnFilter,
  ColumnLayout,
  DataTableGrouping,
  DataTableRow,
  FilterOption,
} from "@web-monorepo/ui-lib";
import type { KeyboardEvent } from "react";
import { createContext, use, useState } from "react";

import {
  isDerived,
  BUDGETABLE_TYPES,
  BudgetableTypeSchema,
  CATEGORY_TYPE_LABELS,
  DkkSchema,
  HORIZONS,
  HorizonSchema,
  OWNER_LABELS,
  OwnerTag,
  ParentGroupSchema,
  ScenarioDot,
  ScenarioTag,
  SearchQuerySchema,
  VarianceText,
  budgetFlows,
  inputsById,
  inputsWithScenarios,
  invalidLineCount,
  combineScenarios,
  scenarioLines,
  deleteScenarioCategory,
  jointTransferAmounts,
  peopleInScope,
  removeInScenario,
  restoreInScenario,
  setCategoryBudget,
  setCategoryHorizon,
  setCategoryType,
  setScenarioBudget,
  useBudgetCollections,
  useBudgetLines,
  useCategories,
  useInputs,
  useJointTransfers,
  useScenarios,
  useToday,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type {
  ActiveScenarios,
  BudgetableType,
  Category,
  CategoryId,
  Flows,
  Horizon,
  ParentGroup,
  Person,
  Scenario,
  ScenarioId,
  Scope,
} from "../../../entities/budget/index.ts";
import type {
  TransactionFilter,
  TransactionView,
  TransactionViewChange,
} from "../../../features/transaction-table/index.ts";
import { CategoryDetailDialog } from "../../../widgets/category-detail/index.ts";
import type { ChartView, ChartViewChange } from "../../../widgets/category-detail/index.ts";
import { ScenarioBar, resolveScenarioView } from "../../../widgets/scenario-bar/index.ts";
import type { ScenarioView } from "../../../widgets/scenario-bar/index.ts";
import { budgetRowMatchesSearch, buildBudgetRows } from "../model/budget-rows.ts";
import type { BudgetRow } from "../model/budget-rows.ts";
import {
  BudgetGroupBySchema,
  clearFilters,
  columnFiltersToView,
  sortingToView,
  viewToColumnFilters,
  viewToSorting,
} from "../model/view.ts";
import type { BudgetGroupBy, BudgetView, BudgetViewChange } from "../model/view.ts";
import { AddCategoryDialog } from "./add-category-dialog.tsx";
import { ScenarioCategoryDialog } from "./scenario-category-dialog.tsx";
import { EditGroupsDialog } from "./edit-groups-dialog.tsx";
import { SummaryOperator, SummaryValue } from "./summary-value.tsx";

const SHOW_ARCHIVED_HOTKEY = "A";
const ADD_CATEGORY_HOTKEY = "N";
const EDIT_GROUPS_HOTKEY = "E";
const GROUP_BY_HOTKEY = "B";

const GROUP_BY_OPTIONS = [
  { value: "none", label: "No grouping" },
  { value: "group", label: "Group" },
  { value: "type", label: "Type" },
] as const satisfies readonly { value: BudgetGroupBy; label: string }[];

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
  variance: { alignEnd: true },
  actions: { alignEnd: true },
};

const OpenCategoryContext = createContext<(categoryId: CategoryId) => void>(() => {});
const InvalidLineCountsContext = createContext<ReadonlyMap<CategoryId, number>>(new Map());

const ScenarioContext = createContext<ActiveScenarios>({ active: [], target: undefined });

function scenarioById(active: readonly Scenario[], id: ScenarioId) {
  return active.find((scenario) => scenario.id === id);
}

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
  const { active, target } = use(ScenarioContext);
  const { category, combined } = row.original;
  const addedBy =
    combined.addedBy === undefined ? undefined : scenarioById(active, combined.addedBy);
  const removedBy = combined.removedBy.flatMap((id) => scenarioById(active, id) ?? []);
  if (addedBy !== undefined) {
    return (
      <>
        {addedBy.id === target?.id ? <CategoryNameButton category={category} /> : category.name}
        <ScenarioTag color={addedBy.color}>New · {addedBy.name}</ScenarioTag>
        {isDerived(category) ? <DerivedBadges category={category} /> : undefined}
      </>
    );
  }
  return (
    <>
      <CategoryNameButton category={category} isStruck={removedBy.length > 0} />
      {removedBy.map((scenario) => (
        <ScenarioTag key={scenario.id} color={scenario.color}>
          Removed · {scenario.name}
        </ScenarioTag>
      ))}
      {category.archived ? (
        <Badge variant="outline" className="ml-1.5">
          Archived
        </Badge>
      ) : undefined}
      {isDerived(category) ? <DerivedBadges category={category} /> : undefined}
    </>
  );
}

function CategoryNameButton({
  category,
  isStruck = false,
}: {
  category: Category;
  isStruck?: boolean;
}) {
  const onOpenCategory = use(OpenCategoryContext);
  return (
    <button
      type="button"
      className="cursor-pointer rounded-sm text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      onClick={() => {
        onOpenCategory(category.id);
      }}
    >
      <span className={cn(isStruck && "line-through")}>{category.name}</span>
    </button>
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
  const { category, combined } = row.original;
  if (combined.addedBy !== undefined) {
    return <span className="px-2.5 text-sm">{SHORT_TYPE_LABELS[category.type]}</span>;
  }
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
  const { category, combined } = row.original;
  if (combined.addedBy !== undefined) {
    return <span className="px-2.5 text-muted-foreground">—</span>;
  }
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

function budgetBreakdown(row: BudgetRow, person: Person, active: readonly Scenario[]) {
  const { combined } = row;
  const realBudget = combined.realBudgets?.[person];
  if (realBudget === undefined) {
    const owner =
      combined.addedBy === undefined ? undefined : scenarioById(active, combined.addedBy);
    return owner === undefined ? undefined : `New in ${owner.name}`;
  }
  const lines = [
    ...combined.changes[person].map(
      ({ scenarioId, amount }) =>
        `${scenarioById(active, scenarioId)?.name ?? "?"} ${formatDkkSigned(amount)}`,
    ),
    ...combined.removedBy.map((id) => `${scenarioById(active, id)?.name ?? "?"} removes it`),
  ];
  return lines.length === 0
    ? undefined
    : [
        `Real ${formatDkk(realBudget)}`,
        ...lines,
        `= ${formatDkk(row.category.budgets[person])}`,
      ].join("\n");
}

function BudgetCell({ row, person }: { row: DataTableRow<BudgetRow>; person: Person }) {
  const collections = useBudgetCollections();
  const { active, target } = use(ScenarioContext);
  const { category, combined } = row.original;
  if (isDerived(category) && (target === undefined || combined.addedBy !== undefined)) {
    return (
      <span
        className="inline-block w-20 px-2 text-right"
        aria-label={`${OWNER_LABELS[person]} budget for ${category.name}`}
      >
        {formatDkk(category.budgets[person])}
      </span>
    );
  }
  const isEditable =
    target === undefined ||
    (combined.removedBy.length === 0 &&
      (combined.addedBy === undefined || combined.addedBy === target.id));
  return (
    <span
      className="inline-flex items-center justify-end gap-1"
      title={budgetBreakdown(row.original, person, active)}
    >
      {target === undefined ? undefined : (
        <span className="flex w-5 justify-end gap-0.5">
          {combined.changes[person].map(({ scenarioId }) => {
            const scenario = scenarioById(active, scenarioId);
            return scenario === undefined ? undefined : (
              <ScenarioDot key={scenarioId} color={scenario.color} />
            );
          })}
        </span>
      )}
      <MoneyField
        size="sm"
        className="w-20"
        data-budget-field=""
        aria-label={`${OWNER_LABELS[person]} budget for ${category.name}`}
        value={category.budgets[person]}
        disabled={!isEditable}
        onValueChange={(next) => {
          const total = DkkSchema.parse(next);
          if (target === undefined) {
            setCategoryBudget({ collections, category, owner: person, budget: total });
          } else {
            setScenarioBudget({
              collections,
              scenario: target,
              row: combined,
              person,
              total,
            });
          }
        }}
        onKeyDown={focusNextBudgetField}
      />
    </span>
  );
}

function ChangeText({ row }: { row: BudgetRow }) {
  const diff = row.budget - row.real;
  if (diff === 0) {
    return <span className="text-xs text-muted-foreground">±0</span>;
  }
  return (
    <span
      className={cn(
        "text-xs whitespace-nowrap",
        row.changeBadness > 0 ? "text-destructive-foreground" : "text-info-foreground",
      )}
    >
      {formatDkkSigned(diff)}
    </span>
  );
}

function ScenarioActionCell({ row }: { row: DataTableRow<BudgetRow> }) {
  const collections = useBudgetCollections();
  const { target } = use(ScenarioContext);
  const { category, combined } = row.original;
  if (target === undefined) {
    return;
  }
  if (combined.addedBy === target.id) {
    return (
      <Button
        size="xs"
        variant="ghost"
        onClick={() => {
          deleteScenarioCategory({ collections, scenario: target, category });
        }}
      >
        Delete
      </Button>
    );
  }
  if (combined.addedBy !== undefined) {
    return;
  }
  if (target.overrides[category.id]?.kind === "remove") {
    return (
      <Button
        size="xs"
        variant="ghost"
        onClick={() => {
          restoreInScenario({ collections, scenario: target, category });
        }}
      >
        Restore
      </Button>
    );
  }
  return combined.removedBy.length > 0 ? undefined : (
    <Button
      size="xs"
      variant="ghost"
      onClick={() => {
        removeInScenario({ collections, scenario: target, category });
      }}
    >
      Remove
    </Button>
  );
}

function budgetColumns(people: readonly Person[], inScenario: boolean) {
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
    ...(inScenario
      ? [
          helper.accessor((row) => row.real, {
            id: "actual",
            header: "Real / mth",
            cell: ({ row }) =>
              row.original.combined.realBudgets === undefined ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                formatDkk(row.original.real)
              ),
            sortDescFirst: true,
          }),
          helper.accessor((row) => row.changeBadness, {
            id: "variance",
            header: "Δ vs real",
            cell: ({ row }) => <ChangeText row={row.original} />,
            sortDescFirst: true,
          }),
          helper.display({ id: "actions", header: "", cell: ScenarioActionCell }),
        ]
      : [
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
        ]),
  ]);
}

const COLUMNS_BY_SCOPE = {
  real: {
    all: budgetColumns(peopleInScope("all"), false),
    martin: budgetColumns(peopleInScope("martin"), false),
    vibeke: budgetColumns(peopleInScope("vibeke"), false),
  },
  scenario: {
    all: budgetColumns(peopleInScope("all"), true),
    martin: budgetColumns(peopleInScope("martin"), true),
    vibeke: budgetColumns(peopleInScope("vibeke"), true),
  },
} satisfies Record<"real" | "scenario", Record<Scope, unknown>>;

const inflow = (flows: Flows) => flows.income + flows.transfersIn;
const disposable = (flows: Flows) => inflow(flows) - flows.fixed;
const profit = (flows: Flows) => disposable(flows) - flows.variable;

function SummaryComparison({
  planned,
  real,
  pick,
  isGoodUp,
}: {
  planned: Flows;
  real: Flows;
  pick: (flows: Flows) => number;
  isGoodUp: boolean;
}) {
  const diff = pick(planned) - pick(real);
  return (
    <>
      real {formatDkk(pick(real))}{" "}
      <span
        className={cn(
          diff !== 0 &&
            (diff > 0 === isGoodUp ? "text-info-foreground" : "text-destructive-foreground"),
        )}
      >
        {diff === 0 ? "±0" : formatDkkSigned(diff)}
      </span>
    </>
  );
}

function facetOptions<Value extends string>(
  facets: Map<unknown, number>,
  values: readonly Value[],
  label: (value: Value) => string,
): FilterOption<Value>[] {
  return values
    .filter((value) => facets.has(value))
    .map((value) => ({ value, label: label(value), count: facets.get(value) ?? 0 }));
}

function sumOf(rows: readonly BudgetRow[], pick: (row: BudgetRow) => number) {
  return rows.reduce((sum, row) => sum + pick(row), 0);
}

function budgetGrouping(
  groupBy: BudgetGroupBy,
  people: readonly Person[],
  inScenario: boolean,
): DataTableGrouping<BudgetRow> | undefined {
  if (groupBy === "none") {
    return;
  }
  return {
    columnId: groupBy,
    label: (value) =>
      groupBy === "type"
        ? CATEGORY_TYPE_LABELS[BudgetableTypeSchema.parse(value)]
        : ParentGroupSchema.parse(value),
    summary: (rows) => ({
      ...Object.fromEntries(
        people.map((person) => [
          person,
          formatDkk(sumOf(rows, (row) => row.category.budgets[person])),
        ]),
      ),
      total: formatDkk(sumOf(rows, (row) => row.budget)),
      actual: formatDkk(sumOf(rows, (row) => (inScenario ? row.real : row.actual))),
    }),
  };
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
  scenarioView,
  onScenarioViewChange,
}: {
  scenarioView: ScenarioView;
  onScenarioViewChange: (view: ScenarioView) => void;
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
  const inputs = useInputs();
  const transactions = useTransactions();
  const today = useToday();
  const [search, setSearch] = useSearchText(view.q);
  const [showArchived, setShowArchived] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isEditingGroups, setIsEditingGroups] = useState(false);
  const isMobile = useIsMobile();
  const groupBy = view.groupBy ?? "none";
  const setGroupBy = (next: BudgetGroupBy) => {
    onViewChange({ ...view, groupBy: next === "none" ? undefined : next });
  };
  useHotkey(GROUP_BY_HOTKEY, () => {
    const index = GROUP_BY_OPTIONS.findIndex((option) => option.value === groupBy);
    setGroupBy(GROUP_BY_OPTIONS[(index + 1) % GROUP_BY_OPTIONS.length]?.value ?? "none");
  });

  const scenarios = useScenarios();
  const resolvedScenarios = resolveScenarioView(scenarioView, scenarios);
  const { active, target } = resolvedScenarios;
  const inScenario = target !== undefined;
  const combined = combineScenarios({ categories, scenarios: active, inputs, lines: budgetLines });
  const scenarioInputs = inputsById(inputsWithScenarios(inputs, active));
  const allLines = [...budgetLines, ...scenarioLines(active)];
  const invalidLineCounts = new Map(
    combined
      .filter((row) => isDerived(row.category))
      .map((row) => [row.category.id, invalidLineCount(row.category.id, allLines, scenarioInputs)]),
  );
  const [scenarioCategory, setScenarioCategory] = useState<{ id: CategoryId; open: boolean }>();
  const openCategory = (categoryId: CategoryId) => {
    if (combined.some((row) => row.category.id === categoryId && row.addedBy !== undefined)) {
      setScenarioCategory({ id: categoryId, open: true });
    } else {
      onDetailCategoryChange(categoryId);
    }
  };

  const jointTransfers = jointTransferAmounts(useJointTransfers());
  const realPlanned = budgetFlows({ categories, scope, jointTransfers });
  const planned = budgetFlows({
    categories: combined.map((row) => row.category),
    scope,
    jointTransfers,
  });
  const comparison = (pick: (flows: Flows) => number, isGoodUp: boolean) =>
    inScenario ? (
      <SummaryComparison planned={planned} real={realPlanned} pick={pick} isGoodUp={isGoodUp} />
    ) : undefined;
  const rows = buildBudgetRows({ combined, transactions, scope, today, showArchived });
  const shownRows = rows.filter((row) =>
    budgetRowMatchesSearch(row, SearchQuerySchema.parse(search)),
  );

  const columnFilters = viewToColumnFilters(view);
  const sorting = viewToSorting(view);
  const table = useTable({
    features: dataTableFeatures,
    columns: COLUMNS_BY_SCOPE[inScenario ? "scenario" : "real"][scope],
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
      <ScenarioBar
        scenarios={scenarios}
        resolved={resolvedScenarios}
        onViewChange={onScenarioViewChange}
      />
      <section
        aria-label="Budgeted month"
        className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center rounded-xl border bg-card pb-2.5"
      >
        <SummaryValue
          label={scope === "all" ? "Income" : "Income + transfers in"}
          comparison={comparison(inflow, true)}
        >
          {formatDkk(inflow(planned))}
        </SummaryValue>
        <SummaryOperator>−</SummaryOperator>
        <SummaryValue label="Fixed" comparison={comparison((flows) => flows.fixed, false)}>
          {formatDkk(planned.fixed)}
        </SummaryValue>
        <SummaryOperator>−</SummaryOperator>
        <SummaryValue label="Variable" comparison={comparison((flows) => flows.variable, false)}>
          {formatDkk(planned.variable)}
        </SummaryValue>
        <div className="col-start-3 mx-2 rounded-lg border bg-muted">
          <SummaryValue label="Disposable" comparison={comparison(disposable, true)}>
            {formatDkkSigned(disposable(planned))}
          </SummaryValue>
        </div>
        <div className="col-start-5 mx-2 rounded-lg border bg-muted">
          <SummaryValue
            label={inScenario ? "Budgeted profit / mth · scenarios" : "Budgeted profit / mth"}
            comparison={comparison(profit, true)}
          >
            <span className={cn(profit(planned) < 0 && "text-destructive-foreground")}>
              {formatDkkSigned(profit(planned))}
            </span>
          </SummaryValue>
        </div>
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
            <SegmentedControl
              aria-label="Group by"
              options={GROUP_BY_OPTIONS}
              value={groupBy}
              onValueChange={(next) => {
                setGroupBy(BudgetGroupBySchema.parse(next));
              }}
            />
            {isMobile ? undefined : <Kbd aria-hidden="true">{GROUP_BY_HOTKEY}</Kbd>}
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
              {target === undefined ? "Add category" : `Add category to ${target.name}`}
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
        <OpenCategoryContext value={openCategory}>
          <InvalidLineCountsContext value={invalidLineCounts}>
            <ScenarioContext value={{ active, target }}>
              <DataTable
                table={table}
                columnLayout={COLUMN_LAYOUT}
                filters={filters}
                fixedLayout={false}
                grouping={budgetGrouping(groupBy, peopleInScope(scope), inScenario)}
                emptyText="No categories."
                noMatchText="No categories match the filters."
                isDimmed={(row) => row.category.archived || row.combined.removedBy.length > 0}
              />
            </ScenarioContext>
          </InvalidLineCountsContext>
        </OpenCategoryContext>
        <p className="text-xs text-muted-foreground">
          {visibleRows.length === rows.length
            ? `${rows.length} categories`
            : `${visibleRows.length} of ${rows.length} categories`}{" "}
          {inScenario ? (
            <>
              · Edits go to {target.name}: type the total you want and the scenario stores the
              difference from the real budget · Δ = scenario − real ·{" "}
              <span className="text-destructive-foreground">red</span> is bad ·{" "}
              <span className="text-info-foreground">blue</span> is good
            </>
          ) : (
            <>
              · Variance = actual − budget ·{" "}
              <span className="text-destructive-foreground">red</span> is bad (overspent, or behind
              on income/savings) · <span className="text-info-foreground">blue</span> is good
            </>
          )}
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
        scenario={target}
        onClose={() => {
          setIsAdding(false);
        }}
        onAdded={(categoryId) => {
          setIsAdding(false);
          if (target === undefined) {
            onDetailCategoryChange(categoryId);
          }
        }}
      />
      <ScenarioCategoryDialog
        row={combined.find(
          (row) => row.category.id === scenarioCategory?.id && row.addedBy === target?.id,
        )}
        open={scenarioCategory?.open === true}
        scenarios={resolvedScenarios}
        onClose={() => {
          setScenarioCategory((current) => current && { ...current, open: false });
        }}
      />
      <CategoryDetailDialog
        scenarios={resolvedScenarios}
        categoryId={detailCategoryId}
        categoryOrder={visibleRows
          .filter((row) => row.original.combined.addedBy === undefined)
          .map((row) => row.original.category.id)}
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
