import { useHotkey } from "@tanstack/react-hotkeys";
import {
  HotkeyButton,
  Kbd,
  MoneyField,
  SelectCombobox,
  SegmentedControl,
  cn,
  formatDkk,
  formatDkkSigned,
  useIsMobile,
} from "@web-monorepo/ui-lib";
import type { KeyboardEvent, ReactNode } from "react";
import { useState } from "react";

import {
  BUDGETABLE_TYPES,
  BudgetableTypeSchema,
  CATEGORY_TYPE_LABELS,
  DkkSchema,
  HORIZONS,
  HorizonSchema,
  OWNER_LABELS,
  OwnerTag,
  SCOPE_NOTES,
  VarianceBar,
  VarianceText,
  budgetFlows,
  jointTransferAmounts,
  peopleInScope,
  setCategoryBudget,
  setCategoryHorizon,
  setCategoryType,
  useBudgetCollections,
  useCategories,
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
import type { TransactionFilter } from "../../../features/transaction-table/index.ts";
import { CategoryDetailDialog } from "../../../widgets/category-detail/index.ts";
import { BUDGET_SORTS, VARIANCE_FILTERS, buildBudgetGroups } from "../model/budget-rows.ts";
import type { BudgetGroup, BudgetSort, VarianceFilter } from "../model/budget-rows.ts";

const VARIANCE_FILTER_HOTKEY = "F";
const SORT_HOTKEY = "S";
const COLLAPSE_ALL_HOTKEY = "C";
const CLEAR_TYPE_FILTER_HOTKEY = "X";

const VARIANCE_FILTER_OPTIONS = [
  { value: "all", label: "All" },
  { value: "over", label: "Over / behind" },
  { value: "under", label: "Under / ahead" },
] as const satisfies readonly { value: VarianceFilter; label: string }[];

const SORT_OPTIONS = [
  { value: "variance", label: "Largest overspend first" },
  { value: "sheet", label: "Sheet order" },
] as const satisfies readonly { value: BudgetSort; label: string }[];

const SHORT_TYPE_LABELS = {
  income: "Income",
  fixed: "Fixed",
  variable: "Variable",
  saving: "Savings",
  debt: "Debt paydown",
} as const satisfies Record<BudgetableType, string>;

function cycle<Value>(values: readonly Value[], current: Value) {
  return values[(values.indexOf(current) + 1) % values.length] ?? current;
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

export function BudgetPage({
  scope,
  typeFilter,
  onTypeFilterChange,
  onShowTransactions,
  detailCategoryId,
  onDetailCategoryChange,
}: {
  scope: Scope;
  typeFilter: BudgetableType | undefined;
  onTypeFilterChange: (typeFilter?: BudgetableType) => void;
  onShowTransactions: (filter: TransactionFilter) => void;
  detailCategoryId: CategoryId | undefined;
  onDetailCategoryChange: (categoryId?: CategoryId) => void;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const transactions = useTransactions();
  const today = useToday();
  const isMobile = useIsMobile();
  const [varianceFilter, setVarianceFilter] = useState<VarianceFilter>("all");
  const [sort, setSort] = useState<BudgetSort>("variance");
  const [collapsed, setCollapsed] = useState<ReadonlySet<ParentGroup>>(new Set());

  const people = peopleInScope(scope);
  const jointTransfers = jointTransferAmounts(useJointTransfers());
  const planned = budgetFlows({ categories, scope, jointTransfers });
  const { groups, maxAbsDiff } = buildBudgetGroups({
    categories,
    transactions,
    scope,
    today,
    typeFilter,
    varianceFilter,
    sort,
  });
  const allCollapsed = groups.length > 0 && groups.every((group) => collapsed.has(group.parent));

  useHotkey(VARIANCE_FILTER_HOTKEY, () => {
    setVarianceFilter(cycle(VARIANCE_FILTERS, varianceFilter));
  });
  useHotkey(SORT_HOTKEY, () => {
    setSort(cycle(BUDGET_SORTS, sort));
  });

  const toggleGroup = (parent: ParentGroup) => {
    const next = new Set(collapsed);
    if (!next.delete(parent)) {
      next.add(parent);
    }
    setCollapsed(next);
  };

  const hotkeyHint = (hotkey: string) =>
    isMobile ? undefined : <Kbd aria-hidden="true">{hotkey}</Kbd>;

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Budget</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          {SCOPE_NOTES[scope]} Each category has a budget per person, covering their own spending
          and half of the joint spending. “Actual” is the monthly average over the category’s own
          horizon.
        </p>
      </header>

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

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <SegmentedControl
            aria-label="Variance filter"
            options={VARIANCE_FILTER_OPTIONS}
            value={varianceFilter}
            onValueChange={setVarianceFilter}
          />
          {hotkeyHint(VARIANCE_FILTER_HOTKEY)}
        </div>
        <div className="flex items-center gap-1.5">
          <SegmentedControl
            aria-label="Sort"
            options={SORT_OPTIONS}
            value={sort}
            onValueChange={setSort}
          />
          {hotkeyHint(SORT_HOTKEY)}
        </div>
        {typeFilter === undefined ? undefined : (
          <HotkeyButton
            hotkey={CLEAR_TYPE_FILTER_HOTKEY}
            size="sm"
            variant="outline"
            aria-label={`Clear filter: ${CATEGORY_TYPE_LABELS[typeFilter]} only`}
            onClick={() => {
              onTypeFilterChange();
            }}
          >
            {CATEGORY_TYPE_LABELS[typeFilter]} only ✕
          </HotkeyButton>
        )}
        <HotkeyButton
          hotkey={COLLAPSE_ALL_HOTKEY}
          size="sm"
          variant="ghost"
          className="ml-auto"
          onClick={() => {
            setCollapsed(allCollapsed ? new Set() : new Set(groups.map((group) => group.parent)));
          }}
        >
          {allCollapsed ? "Expand all" : "Collapse all"}
        </HotkeyButton>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card p-2">
        <table className="w-full border-collapse text-sm tabular-nums">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="px-1 py-1.5 font-medium">Category</th>
              <th className="px-1 py-1.5 font-medium">Type</th>
              <th className="px-1 py-1.5 font-medium">Horizon</th>
              {people.map((person) => (
                <th key={person} className="px-1 py-1.5 text-right font-medium">
                  <OwnerTag owner={person} />
                  <span className="sr-only"> budget / mth</span>
                </th>
              ))}
              <th className="px-1 py-1.5 text-right font-medium">Total / mth</th>
              <th className="px-1 py-1.5 text-right font-medium">Actual / mth</th>
              <th colSpan={2} className="px-1 py-1.5 font-medium">
                vs. budget
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.length === 0 ? (
              <tr>
                <td colSpan={7 + people.length} className="p-4 text-muted-foreground">
                  No categories match.
                </td>
              </tr>
            ) : (
              groups.map((group) => (
                <BudgetGroupRows
                  key={group.parent}
                  group={group}
                  maxAbsDiff={maxAbsDiff}
                  isCollapsed={collapsed.has(group.parent)}
                  onToggle={() => {
                    toggleGroup(group.parent);
                  }}
                  onOpenCategory={onDetailCategoryChange}
                  onBudgetChange={(category, owner, budget) => {
                    setCategoryBudget({
                      collections,
                      category,
                      owner,
                      budget: DkkSchema.parse(budget),
                    });
                  }}
                  onTypeChange={(category, type) => {
                    setCategoryType({ collections, category, type });
                  }}
                  onHorizonChange={(category, horizon) => {
                    setCategoryHorizon({ collections, category, horizon });
                  }}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Variance = actual − budget · <span className="text-destructive-foreground">red</span> is bad
        (overspent, or behind on income/savings) ·{" "}
        <span className="text-info-foreground">blue</span> is good
      </p>
      <CategoryDetailDialog
        categoryId={detailCategoryId}
        categoryOrder={groups.flatMap((group) => group.rows.map((row) => row.category.id))}
        scope={scope}
        onOpenCategory={onDetailCategoryChange}
        onClose={() => {
          onDetailCategoryChange();
        }}
        onShowTransactions={onShowTransactions}
      />
    </div>
  );
}

function SummaryValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-32 flex-1 px-3.5 py-2.5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-base font-semibold whitespace-nowrap tabular-nums">
        {children}
      </div>
    </div>
  );
}

function SummaryOperator({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden="true" className="px-0.5 text-muted-foreground">
      {children}
    </div>
  );
}

function BudgetGroupRows({
  group,
  maxAbsDiff,
  isCollapsed,
  onToggle,
  onOpenCategory,
  onBudgetChange,
  onTypeChange,
  onHorizonChange,
}: {
  group: BudgetGroup;
  maxAbsDiff: number;
  isCollapsed: boolean;
  onToggle: () => void;
  onOpenCategory: (categoryId: CategoryId) => void;
  onBudgetChange: (category: Category, person: Person, budget: number) => void;
  onTypeChange: (category: Category, type: BudgetableType) => void;
  onHorizonChange: (category: Category, horizon: Horizon) => void;
}) {
  const groupDiff = group.actual - group.budget;
  return (
    <>
      <tr className="border-b bg-muted/40 font-medium">
        <td className="px-1 py-1.5" colSpan={3}>
          <button
            type="button"
            aria-expanded={!isCollapsed}
            className="flex cursor-pointer items-center gap-1.5 rounded-sm outline-none hover:text-foreground/80 focus-visible:ring-2 focus-visible:ring-ring"
            onClick={onToggle}
          >
            <span
              aria-hidden="true"
              className={cn(
                "inline-block text-xs transition-transform",
                isCollapsed && "-rotate-90",
              )}
            >
              ▾
            </span>
            {group.parent}
            <span className="font-normal text-muted-foreground">· {group.rows.length}</span>
          </button>
        </td>
        {group.budgetsByPerson.map(({ person, budget }) => (
          <td key={person} className="px-1 py-1.5 text-right font-normal text-muted-foreground">
            {formatDkk(budget)}
          </td>
        ))}
        <td className="px-1 py-1.5 text-right">{formatDkk(group.budget)}</td>
        <td className="px-1 py-1.5 text-right">{formatDkk(group.actual)}</td>
        <td className="px-1 py-1.5">
          <VarianceBar diff={groupDiff} badness={group.badness} maxAbs={maxAbsDiff} />
        </td>
        <td className="px-1 py-1.5">
          <VarianceText diff={groupDiff} badness={group.badness} compact />
        </td>
      </tr>
      {isCollapsed
        ? undefined
        : group.rows.map(({ category, actual, budget, badness }) => (
            <tr key={category.id} className="border-b border-border/50 last:border-0">
              <td className="py-1 pr-1 pl-6">
                <button
                  type="button"
                  className="cursor-pointer rounded-sm text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    onOpenCategory(category.id);
                  }}
                >
                  {category.name}
                </button>
              </td>
              <td className="px-1 py-1">
                <SelectCombobox
                  size="sm"
                  variant="ghost"
                  className="min-w-28"
                  aria-label={`Type of ${category.name}`}
                  options={BUDGETABLE_TYPES.map((type) => ({
                    value: type,
                    label: SHORT_TYPE_LABELS[type],
                  }))}
                  value={category.type}
                  onValueChange={(type) => {
                    onTypeChange(category, BudgetableTypeSchema.parse(type));
                  }}
                />
              </td>
              <td className="px-1 py-1">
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
                    onHorizonChange(category, horizon);
                  }}
                />
              </td>
              {group.budgetsByPerson.map(({ person }) => (
                <td key={person} className="px-1 py-1 text-right">
                  <MoneyField
                    size="sm"
                    className="w-20"
                    data-budget-field=""
                    aria-label={`${OWNER_LABELS[person]} budget for ${category.name}`}
                    value={category.budgets[person]}
                    onValueChange={(next) => {
                      onBudgetChange(category, person, next);
                    }}
                    onKeyDown={focusNextBudgetField}
                  />
                </td>
              ))}
              <td className="px-1 py-1 text-right">{formatDkk(budget)}</td>
              <td className="px-1 py-1 text-right">{formatDkk(actual)}</td>
              <td className="px-1 py-1">
                <VarianceBar diff={actual - budget} badness={badness} maxAbs={maxAbsDiff} />
              </td>
              <td className="px-1 py-1">
                <VarianceText diff={actual - budget} badness={badness} compact />
              </td>
            </tr>
          ))}
    </>
  );
}
