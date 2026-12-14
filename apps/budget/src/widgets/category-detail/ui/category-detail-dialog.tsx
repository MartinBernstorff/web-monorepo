import { HotkeysProvider } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Button,
  DestructiveActionButton,
  Dialog,
  DialogDescription,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
  InlineTextForm,
  Kbd,
  MoneyField,
  Popover,
  PopoverPopup,
  SelectCombobox,
  cn,
  formatDkk,
  formatIsoDate,
  useIsMobile,
} from "@web-monorepo/ui-lib";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import {
  isDerived,
  BUDGETABLE_TYPES,
  BudgetableTypeSchema,
  CATEGORY_TYPE_LABELS,
  CategoryNameSchema,
  DkkSchema,
  HORIZONS,
  HorizonSchema,
  IsoDateSchema,
  OWNER_LABELS,
  OwnerTag,
  SCOPE_LABELS,
  ScenarioDot,
  VarianceText,
  actualFor,
  addDays,
  badness,
  budgetFor,
  amountInScope,
  categoryNameProblem,
  categoryUsage,
  deleteCategory,
  groupNames,
  makeCategoryDerived,
  makeCategoryPlain,
  moveToScenario,
  renameCategory,
  resolveGroup,
  setCategoryArchived,
  setCategoryParent,
  peopleInScope,
  scopeWeights,
  setCategoryBudget,
  setCategoryHorizon,
  setCategoryType,
  useAccounts,
  useBudgetCollections,
  useCategories,
  useScenarios,
  useToday,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type {
  ActiveScenarios,
  Category,
  CategoryId,
  OwnerWeights,
  Person,
  Scope,
} from "../../../entities/budget/index.ts";
import { TransactionTable, transactionColumns } from "../../../features/transaction-table/index.ts";
import type {
  TransactionFilter,
  TransactionView,
  TransactionViewChange,
  TransactionRow,
} from "../../../features/transaction-table/index.ts";
import type { ChartView, ChartViewChange } from "../model/chart-view.ts";
import { averageInRange, isInRange, monthlyHistory, roundBudget } from "../model/history.ts";
import type { MonthRange } from "../model/history.ts";
import { accountSeries } from "./account-series.ts";
import { DerivedBudgetSection } from "./derived-budget-section.tsx";
import { HistoryChart, monthLabel } from "./history-chart.tsx";

const CLEAR_FILTERS_HOTKEY = "X";
const NEXT_CATEGORY_HOTKEY = "J";
const PREVIOUS_CATEGORY_HOTKEY = "K";
const RENAME_HOTKEY = "R";
const CHANGE_GROUP_HOTKEY = "G";
const ARCHIVE_HOTKEY = "A";
const DELETE_HOTKEY = "Mod+Backspace";
const DERIVE_HOTKEY = "D";
const MOVE_TO_SCENARIO_HOTKEY = "M";

const USE_AVERAGE_HOTKEYS = {
  martin: "1",
  vibeke: "2",
} as const satisfies Record<Person, HotkeyChord>;
const MIN_HISTORY_MONTHS = 24;
const columns = transactionColumns<TransactionRow>();

function MoveToScenarioButton({
  category,
  disabled,
  onMoved,
}: {
  category: Category;
  disabled: boolean;
  onMoved: () => void;
}) {
  const collections = useBudgetCollections();
  const scenarios = useScenarios();
  const anchor = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  if (scenarios.length === 0) {
    return;
  }
  return (
    <span ref={anchor} className="inline-flex">
      <HotkeyButton
        hotkey={MOVE_TO_SCENARIO_HOTKEY}
        size="xs"
        variant="outline"
        disabled={disabled}
        aria-expanded={isOpen}
        onClick={() => {
          setIsOpen(!isOpen);
        }}
      >
        Move to scenario
      </HotkeyButton>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverPopup anchor={anchor} align="start" className="w-56">
          <fieldset aria-label="Move to scenario" className="flex flex-col">
            {scenarios.map((scenario) => (
              <Button
                key={scenario.id}
                size="sm"
                variant="ghost"
                className="justify-start"
                onClick={() => {
                  setIsOpen(false);
                  onMoved();
                  moveToScenario({ collections, scenario, category });
                }}
              >
                <ScenarioDot color={scenario.color} />
                {scenario.name}
              </Button>
            ))}
          </fieldset>
        </PopoverPopup>
      </Popover>
    </span>
  );
}

function keepDialogOpenOnEscape(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === "Escape") {
    event.stopPropagation();
  }
}

export function CategoryDetailDialog({
  categoryId,
  categoryOrder,
  scope,
  onOpenCategory,
  onClose,
  onShowTransactions,
  tableView,
  onTableViewChange,
  chartView,
  onChartViewChange,
  onFinishReview,
  scenarios,
}: {
  scenarios?: ActiveScenarios | undefined;
  categoryId: CategoryId | undefined;
  categoryOrder: readonly CategoryId[];
  scope: Scope;
  onOpenCategory: (categoryId: CategoryId) => void;
  onClose: () => void;
  onShowTransactions: (filter: TransactionFilter) => void;
  tableView: TransactionView;
  onTableViewChange: TransactionViewChange;
  chartView: ChartView;
  onChartViewChange: ChartViewChange;
  onFinishReview?: () => void;
}) {
  const category = useCategories().find((candidate) => candidate.id === categoryId);
  const [shownCategory, setShownCategory] = useState(category);
  if (category !== undefined && category !== shownCategory) {
    setShownCategory(category);
  }
  return (
    <Dialog
      open={category !== undefined}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogPopup showCloseButton={false} className="max-w-6xl">
        {shownCategory === undefined ? undefined : (
          <HotkeysProvider
            scope="category-detail"
            exclusive={{ allow: [ACTION_TOAST_HOTKEY_SCOPE] }}
            enabled={category !== undefined}
          >
            <CategoryDetail
              key={shownCategory.id}
              category={shownCategory}
              scope={scope}
              previousCategoryId={neighbour(categoryOrder, shownCategory.id, -1)}
              nextCategoryId={neighbour(categoryOrder, shownCategory.id, 1)}
              onOpenCategory={onOpenCategory}
              onClose={onClose}
              onShowTransactions={onShowTransactions}
              tableView={tableView}
              onTableViewChange={onTableViewChange}
              chartView={chartView}
              onChartViewChange={onChartViewChange}
              scenarios={scenarios}
              review={
                onFinishReview === undefined
                  ? undefined
                  : {
                      position: categoryOrder.indexOf(shownCategory.id) + 1,
                      total: categoryOrder.length,
                      onFinish: onFinishReview,
                    }
              }
            />
          </HotkeysProvider>
        )}
      </DialogPopup>
    </Dialog>
  );
}

function neighbour(order: readonly CategoryId[], id: CategoryId, step: 1 | -1) {
  const index = order.indexOf(id);
  return index === -1 ? undefined : order[index + step];
}

function CategoryDetail({
  category,
  scope,
  previousCategoryId,
  nextCategoryId,
  onOpenCategory,
  onClose,
  onShowTransactions,
  tableView,
  onTableViewChange,
  chartView,
  onChartViewChange,
  review,
  scenarios,
}: {
  scenarios: ActiveScenarios | undefined;
  category: Category;
  scope: Scope;
  previousCategoryId: CategoryId | undefined;
  nextCategoryId: CategoryId | undefined;
  onOpenCategory: (categoryId: CategoryId) => void;
  onClose: () => void;
  onShowTransactions: (filter: TransactionFilter) => void;
  tableView: TransactionView;
  onTableViewChange: TransactionViewChange;
  chartView: ChartView;
  onChartViewChange: ChartViewChange;
  review: { position: number; total: number; onFinish: () => void } | undefined;
}) {
  const collections = useBudgetCollections();
  const accounts = useAccounts();
  const transactions = useTransactions();
  const today = useToday();
  const isMobile = useIsMobile();
  const { range } = chartView;
  const accountFilter = new Set(chartView.accounts);
  const [editing, setEditing] = useState<"name" | "group">();
  const categories = useCategories();
  const usage = categoryUsage(new Set([category.id]), transactions, accounts);
  const stopEditing = () => {
    setEditing(undefined);
  };

  const people = peopleInScope(scope);
  const weights = scopeWeights(scope);
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const horizon = HORIZONS[category.horizon];
  const horizonFrom = addDays(today, -horizon.days);
  const horizonShortLabel = horizon.months < 1 ? "1-wk" : `${horizon.months}-mth`;
  const historyMonths = Math.max(MIN_HISTORY_MONTHS, Math.ceil(horizon.months));
  const actualOf = (forWeights: OwnerWeights) =>
    actualFor({ category, transactions, weights: forWeights, today, window: horizon });

  const history = monthlyHistory({
    category,
    transactions,
    weights,
    today,
    months: historyMonths,
  });
  const series = accountSeries(history, accountById);
  const filteredSeries = series.filter((entry) => accountFilter.has(entry.key));
  const otherSeries = series.filter((entry) => !accountFilter.has(entry.key));
  const isAccountFiltered = filteredSeries.length > 0;
  const inScope = transactions.filter(
    (transaction) =>
      transaction.categoryId === category.id &&
      amountInScope(transaction, scope) !== undefined &&
      (!isAccountFiltered || filteredSeries.some((entry) => entry.matches(transaction.accountId))),
  );
  const hasFilters = range !== undefined || isAccountFiltered;
  const inHorizon = inScope.filter((transaction) => transaction.date > horizonFrom);
  const earlier = inScope.filter((transaction) => transaction.date <= horizonFrom);
  const visibleRows =
    range === undefined
      ? [...inHorizon, ...earlier]
      : inScope.filter((transaction) => isInRange(transaction.date, range));
  const tableRows = visibleRows.flatMap((transaction) => {
    const account = accountById.get(transaction.accountId);
    const amount = amountInScope(transaction, scope);
    return account === undefined || amount === undefined
      ? []
      : [{ transaction, account, category, amount }];
  });

  const totalBudget = budgetFor(category, scope);
  const isDerivedCategory = isDerived(category);
  const totalActual = actualOf(weights);

  const selectionProps = {
    selection: range,
    onSelectionChange: (next: MonthRange | undefined) => {
      onChartViewChange({ ...chartView, range: next });
    },
  };

  return (
    <>
      <header className="flex items-start justify-between gap-3 border-b px-6 pt-5 pb-4">
        <div>
          {editing === "group" ? (
            <InlineTextForm
              label="Group"
              initialValue={category.parent}
              suggestions={groupNames(categories)}
              problem={(value) =>
                resolveGroup(categories, value) === undefined ? "Enter a group." : undefined
              }
              submitLabel={(value) => {
                const group = resolveGroup(categories, value);
                return group !== undefined && groupNames(categories).includes(group)
                  ? `Move to ${group}`
                  : "Move to new group";
              }}
              onSubmit={(value) => {
                const parent = resolveGroup(categories, value);
                if (parent !== undefined) {
                  setCategoryParent({ collections, category, parent });
                }
                stopEditing();
              }}
              onCancel={stopEditing}
            />
          ) : (
            <DialogDescription>
              {category.parent} · {SCOPE_LABELS[scope]}
              {isDerivedCategory ? " · Derived budget" : ""} · Last reviewed{" "}
              {category.lastReviewed === undefined ? "never" : formatIsoDate(category.lastReviewed)}
            </DialogDescription>
          )}
          {editing === "name" ? (
            <InlineTextForm
              label="Name"
              initialValue={category.name}
              problem={(value) => categoryNameProblem(categories, value, category.id)}
              submitLabel={() => "Save name"}
              onSubmit={(value) => {
                renameCategory({
                  collections,
                  category,
                  name: CategoryNameSchema.parse(value.trim()),
                });
                stopEditing();
              }}
              onCancel={stopEditing}
            />
          ) : (
            <DialogTitle className="mt-1 text-2xl">
              {category.name}
              {category.archived ? (
                <span className="text-base font-normal text-muted-foreground">{" · Archived"}</span>
              ) : undefined}
            </DialogTitle>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
            <div className="flex items-center gap-1.5">
              Type
              <SelectCombobox
                aria-label="Type"
                size="sm"
                className="w-48"
                options={BUDGETABLE_TYPES.map((type) => ({
                  value: type,
                  label: CATEGORY_TYPE_LABELS[type],
                }))}
                value={category.type}
                onValueChange={(type) => {
                  setCategoryType({
                    collections,
                    category,
                    type: BudgetableTypeSchema.parse(type),
                  });
                }}
              />
            </div>
            <div className="flex items-center gap-1.5">
              Horizon
              <SelectCombobox
                aria-label="Horizon"
                size="sm"
                className="w-36"
                options={HorizonSchema.options.map((option) => ({
                  value: option,
                  label: HORIZONS[option].label,
                }))}
                value={category.horizon}
                onValueChange={(nextHorizon) => {
                  setCategoryHorizon({ collections, category, horizon: nextHorizon });
                }}
              />
            </div>
            <span>Actual is the {horizon.label.toLowerCase()} average per month</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <HotkeyButton
              hotkey={RENAME_HOTKEY}
              size="xs"
              variant="outline"
              disabled={editing !== undefined}
              onClick={() => {
                setEditing("name");
              }}
            >
              Rename
            </HotkeyButton>
            <HotkeyButton
              hotkey={CHANGE_GROUP_HOTKEY}
              size="xs"
              variant="outline"
              disabled={editing !== undefined}
              onClick={() => {
                setEditing("group");
              }}
            >
              Change group
            </HotkeyButton>
            <HotkeyButton
              hotkey={ARCHIVE_HOTKEY}
              size="xs"
              variant="outline"
              onClick={() => {
                setCategoryArchived({ collections, category, archived: !category.archived });
              }}
            >
              {category.archived ? "Restore" : "Archive"}
            </HotkeyButton>
            <HotkeyButton
              hotkey={DERIVE_HOTKEY}
              size="xs"
              variant="outline"
              onClick={() => {
                if (isDerivedCategory) {
                  makeCategoryPlain({ collections, category });
                } else {
                  makeCategoryDerived({ collections, category });
                }
              }}
            >
              {isDerivedCategory ? "Make plain" : "Make derived"}
            </HotkeyButton>
            <DestructiveActionButton
              hotkey={DELETE_HOTKEY}
              size="xs"
              disabled={usage > 0}
              confirmTitle={`Delete ${category.name}?`}
              confirmDescription="Its budgets are removed. No transactions use it."
              confirmLabel="Delete"
              onConfirm={() => {
                onClose();
                deleteCategory({ collections, category });
              }}
            >
              Delete
            </DestructiveActionButton>
            <MoveToScenarioButton
              category={category}
              disabled={usage > 0 || category.archived}
              onMoved={onClose}
            />
            {usage > 0 ? (
              <span>
                {usage === 1
                  ? "1 transaction or account uses"
                  : `${usage} transactions and accounts use`}{" "}
                it, so it can only be archived, not deleted or moved to a scenario.
              </span>
            ) : undefined}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {review === undefined ? undefined : (
            <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {review.position} of {review.total}
            </span>
          )}
          <HotkeyButton
            hotkey={PREVIOUS_CATEGORY_HOTKEY}
            size="xs"
            variant="outline"
            aria-label="Previous category"
            disabled={previousCategoryId === undefined}
            onClick={() => {
              if (previousCategoryId !== undefined) {
                onOpenCategory(previousCategoryId);
              }
            }}
          >
            <ChevronUpIcon />
          </HotkeyButton>
          {nextCategoryId === undefined && review !== undefined ? (
            <HotkeyButton hotkey={NEXT_CATEGORY_HOTKEY} size="xs" onClick={review.onFinish}>
              Finish review
            </HotkeyButton>
          ) : (
            <HotkeyButton
              hotkey={NEXT_CATEGORY_HOTKEY}
              size="xs"
              variant="outline"
              aria-label="Next category"
              disabled={nextCategoryId === undefined}
              onClick={() => {
                if (nextCategoryId !== undefined) {
                  onOpenCategory(nextCategoryId);
                }
              }}
            >
              <ChevronDownIcon />
            </HotkeyButton>
          )}
          <Button variant="outline" aria-keyshortcuts="Escape" onClick={onClose}>
            Close
            {isMobile ? undefined : <Kbd aria-hidden="true">Esc</Kbd>}
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-6 pt-4 pb-6">
        <table className="w-full border-collapse text-sm tabular-nums">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="px-1 py-1.5 font-medium">Whose share</th>
              <th className="px-1 py-1.5 text-right font-medium">Budget / mth</th>
              <th className="px-1 py-1.5 text-right font-medium">Actual / mth</th>
              <th className="px-1 py-1.5 font-medium">Variance</th>
              <th className="px-1 py-1.5">
                <span className="sr-only">Suggestion</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => {
              const budget = category.budgets[person];
              const actual = actualOf(scopeWeights(person));
              const suggestion =
                range === undefined
                  ? { label: horizonShortLabel, amount: roundBudget(actual) }
                  : {
                      label: rangeLabel(range),
                      amount: roundBudget(
                        averageInRange(
                          monthlyHistory({
                            category,
                            transactions,
                            weights: scopeWeights(person),
                            today,
                            months: historyMonths,
                          }),
                          range,
                        ),
                      ),
                    };
              return (
                <tr key={person} className="border-b border-border/50">
                  <td className="px-1 py-1.5">
                    <OwnerTag owner={person} />{" "}
                    <span className="text-xs text-muted-foreground">share</span>
                  </td>
                  <td className="px-1 py-1.5 text-right">
                    {isDerivedCategory ? (
                      <span aria-label={`${OWNER_LABELS[person]} budget for ${category.name}`}>
                        {formatDkk(budget)}
                      </span>
                    ) : (
                      <MoneyField
                        size="sm"
                        className="ml-auto w-24"
                        aria-label={`${OWNER_LABELS[person]} budget for ${category.name}`}
                        value={budget}
                        onKeyDown={keepDialogOpenOnEscape}
                        onValueChange={(next) => {
                          setCategoryBudget({
                            collections,
                            category,
                            owner: person,
                            budget: DkkSchema.parse(next),
                          });
                        }}
                      />
                    )}
                  </td>
                  <td className="px-1 py-1.5 text-right">{formatDkk(actual)}</td>
                  <td className="px-1 py-1.5">
                    <VarianceText
                      actual={actual}
                      budget={budget}
                      badness={badness(category.type, actual, budget)}
                      compact
                    />
                  </td>
                  <td className="px-1 py-1.5 text-right">
                    {isDerivedCategory || suggestion.amount === budget ? undefined : (
                      <HotkeyButton
                        hotkey={USE_AVERAGE_HOTKEYS[person]}
                        size="sm"
                        variant="outline"
                        aria-label={`Use ${OWNER_LABELS[person]} ${suggestion.label} avg · ${formatDkk(suggestion.amount)}`}
                        onClick={() => {
                          setCategoryBudget({
                            collections,
                            category,
                            owner: person,
                            budget: suggestion.amount,
                          });
                        }}
                      >
                        Use {suggestion.label} avg · {formatDkk(suggestion.amount)}
                      </HotkeyButton>
                    )}
                  </td>
                </tr>
              );
            })}
            <tr className="font-medium">
              <td className="px-1 py-1.5">Total</td>
              <td className="px-1 py-1.5 text-right">{formatDkk(totalBudget)}</td>
              <td className="px-1 py-1.5 text-right">{formatDkk(totalActual)}</td>
              <td className="px-1 py-1.5" colSpan={2}>
                <VarianceText
                  actual={totalActual}
                  budget={totalBudget}
                  badness={badness(category.type, totalActual, totalBudget)}
                  compact
                />
              </td>
            </tr>
          </tbody>
        </table>

        {isDerivedCategory ? (
          <DerivedBudgetSection category={category} scenarios={scenarios} />
        ) : undefined}

        <figure>
          <figcaption className="mb-1 flex items-center justify-between gap-4 text-xs text-muted-foreground">
            <span>
              {category.type === "income" ? "Received" : "Spent"} per month from each account
            </span>
            <HotkeyButton
              hotkey={CLEAR_FILTERS_HOTKEY}
              size="sm"
              variant="outline"
              className={cn(!hasFilters && "invisible")}
              disabled={!hasFilters}
              onClick={() => {
                onChartViewChange({});
              }}
            >
              Clear filters
            </HotkeyButton>
          </figcaption>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div>
              {isAccountFiltered ? (
                <>
                  <HistoryChart
                    label="Selected accounts"
                    history={history}
                    series={filteredSeries}
                    reference={undefined}
                    {...selectionProps}
                  />
                  <p className="mt-3 mb-1 text-xs text-muted-foreground">Other accounts</p>
                  <HistoryChart
                    label="Other accounts"
                    history={history}
                    series={otherSeries}
                    reference={undefined}
                    {...selectionProps}
                  />
                </>
              ) : (
                <HistoryChart
                  label="All accounts"
                  history={history}
                  series={series}
                  reference={{
                    budget: totalBudget,
                    horizonAverage: totalActual,
                    horizonMonths: horizon.months,
                    horizonLabel: horizonShortLabel,
                  }}
                  {...selectionProps}
                />
              )}
            </div>
            <div className="flex flex-col items-start gap-1 text-xs text-muted-foreground">
              {series.map((entry) => {
                const isFiltered = accountFilter.has(entry.key);
                return (
                  <HotkeyButton
                    key={entry.key}
                    hotkey={entry.hotkey}
                    size="xs"
                    variant="ghost"
                    aria-pressed={isFiltered}
                    className={cn(
                      "justify-start font-normal",
                      accountFilter.size > 0 && !isFiltered && "opacity-50",
                    )}
                    onClick={() => {
                      const nextAccounts = isFiltered
                        ? [...accountFilter].filter((key) => key !== entry.key)
                        : [...accountFilter, entry.key];
                      onChartViewChange({
                        ...chartView,
                        accounts: nextAccounts.length === 0 ? undefined : nextAccounts,
                      });
                    }}
                  >
                    <span className={cn("size-2.5 rounded-sm", entry.color.swatch)} />
                    {entry.label}
                    {entry.owner === undefined ? undefined : <OwnerTag owner={entry.owner} />}
                  </HotkeyButton>
                );
              })}
              {isAccountFiltered ? undefined : (
                <>
                  <span className="flex items-center gap-1.5 px-2 py-0.5">
                    <span className="h-0.5 w-3 bg-foreground" />
                    Budget
                  </span>
                  <span className="flex items-center gap-1.5 px-2 py-0.5">
                    <span className="h-0.75 w-3 bg-chart-2" />
                    {horizon.label} average
                  </span>
                </>
              )}
            </div>
          </div>
        </figure>

        <section
          aria-label="Transactions"
          className="flex max-h-[calc(100dvh-15rem)] shrink-0 flex-col gap-2"
        >
          {range === undefined ? (
            <h2 className="text-sm font-semibold">
              In the {horizon.label.toLowerCase()} horizon{" "}
              <span className="font-normal text-muted-foreground">
                · since {formatIsoDate(horizonFrom)} · {inHorizon.length} rows
                {earlier.length === 0 ? "" : ` · ${earlier.length} earlier rows greyed out`}
              </span>
            </h2>
          ) : (
            <h2 className="text-sm font-semibold">
              {rangeLabel(range)}{" "}
              <span className="font-normal text-muted-foreground">· {visibleRows.length} rows</span>
            </h2>
          )}
          <TransactionTable
            rows={tableRows}
            columns={columns}
            emptyText="No transactions."
            view={tableView}
            onViewChange={onTableViewChange}
            onShowTransactions={onShowTransactions}
            isDimmed={(row) => range === undefined && row.transaction.date <= horizonFrom}
          />
        </section>
      </div>
    </>
  );
}

function rangeLabel(range: MonthRange) {
  const lastMonth = addDays(range.to, -1).slice(0, 7);
  const first = monthLabel(range.from);
  const last = monthLabel(IsoDateSchema.parse(`${lastMonth}-01`));
  return first === last ? first : `${first} – ${last}`;
}
