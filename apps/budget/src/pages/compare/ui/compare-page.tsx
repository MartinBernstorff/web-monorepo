import { useHotkey } from "@tanstack/react-hotkeys";
import {
  HotkeyButton,
  Kbd,
  SegmentedControl,
  cn,
  formatDkk,
  useIsMobile,
} from "@web-monorepo/ui-lib";

import {
  OWNER_LABELS,
  useCategories,
  useToday,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type { CategoryId, Person, Scope } from "../../../entities/budget/index.ts";
import type {
  TransactionFilter,
  TransactionView,
  TransactionViewChange,
} from "../../../features/transaction-table/index.ts";
import { CategoryDetailDialog } from "../../../widgets/category-detail/index.ts";
import type { ChartView, ChartViewChange } from "../../../widgets/category-detail/index.ts";
import { CompareMeasureSchema, buildCompareRows, isEqualRow } from "../model/compare-rows.ts";
import type { CompareMeasure, CompareRow, CompareView } from "../model/compare-rows.ts";

const MEASURE_HOTKEY = "M";
const SHOW_EQUAL_HOTKEY = "E";
const MAX_BAR_PERCENT = 82;

const MEASURE_LABELS = {
  actual: "Actual",
  budget: "Budget",
} as const satisfies Record<CompareMeasure, string>;

const MEASURE_OPTIONS = CompareMeasureSchema.options.map((measure) => ({
  value: measure,
  label: MEASURE_LABELS[measure],
}));

const PERSON_BAR = {
  martin: "bg-blue-500",
  vibeke: "bg-emerald-500",
} as const satisfies Record<Person, string>;

function Swatch({ person }: { person: Person }) {
  return <span aria-hidden="true" className={cn("size-2.5 rounded-xs", PERSON_BAR[person])} />;
}

function DiffText({ diff }: { diff: number }) {
  if (Math.round(diff) === 0) {
    return <span className="text-xs text-muted-foreground">equal</span>;
  }
  return (
    <span className="whitespace-nowrap tabular-nums">
      <span className="mr-1.5 text-xs text-muted-foreground">
        {OWNER_LABELS[diff > 0 ? "martin" : "vibeke"]}
      </span>
      +{formatDkk(Math.abs(diff))}
    </span>
  );
}

function PersonBar({
  person,
  figures,
  measure,
  max,
}: {
  person: Person;
  figures: CompareRow["martin"];
  measure: CompareMeasure;
  max: number;
}) {
  const percent = (value: number) => (value / max) * MAX_BAR_PERCENT;
  const value = figures[measure];
  const showTick = measure === "actual" && figures.budget !== 0;
  const labelAt = percent(showTick ? Math.max(value, figures.budget) : value);
  const side = person === "martin" ? "right" : "left";
  return (
    <div className="relative h-7">
      {value === 0 ? undefined : (
        <div
          className={cn(
            "absolute top-1.5 h-4",
            PERSON_BAR[person],
            person === "martin" ? "right-0 rounded-l-sm" : "left-0 rounded-r-sm",
          )}
          style={{ width: `${percent(value)}%` }}
        />
      )}
      {showTick ? (
        <div
          aria-hidden="true"
          className="absolute top-0.5 h-6 w-0.5 rounded-full bg-foreground ring-1 ring-background"
          style={{ [side]: `calc(${percent(figures.budget)}% - 1px)` }}
        />
      ) : undefined}
      {value === 0 && !showTick ? undefined : (
        <span
          className="absolute top-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
          style={{ [side]: `calc(${labelAt}% + 6px)` }}
        >
          {formatDkk(value)}
        </span>
      )}
    </div>
  );
}

function RowTooltip({ row }: { row: CompareRow }) {
  return (
    <div className="pointer-events-none absolute top-full left-0 z-10 hidden min-w-48 rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md group-hover:block">
      <div className="font-medium">{row.category.name}</div>
      {(["martin", "vibeke"] as const).map((person) => (
        <div key={person} className="flex justify-between gap-4 tabular-nums">
          <span>{OWNER_LABELS[person]}</span>
          <span>
            {formatDkk(row[person].actual)} of {formatDkk(row[person].budget)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function ComparePage({
  view,
  onViewChange,
  scope,
  onShowTransactions,
  detailCategoryId,
  onDetailCategoryChange,
  detailTableView,
  onDetailTableViewChange,
  detailChartView,
  onDetailChartViewChange,
}: {
  view: CompareView;
  onViewChange: (view: CompareView) => void;
  scope: Scope;
  onShowTransactions: (filter: TransactionFilter) => void;
  detailCategoryId: CategoryId | undefined;
  onDetailCategoryChange: (categoryId?: CategoryId) => void;
  detailTableView: TransactionView;
  onDetailTableViewChange: TransactionViewChange;
  detailChartView: ChartView;
  onDetailChartViewChange: ChartViewChange;
}) {
  const categories = useCategories();
  const transactions = useTransactions();
  const today = useToday();
  const isMobile = useIsMobile();
  const measure = view.measure ?? "actual";
  const setMeasure = (next: CompareMeasure) => {
    onViewChange({ ...view, measure: next === "actual" ? undefined : next });
  };
  useHotkey(MEASURE_HOTKEY, () => {
    setMeasure(measure === "actual" ? "budget" : "actual");
  });

  const showEqual = view.equal === true;
  const allRows = buildCompareRows({ categories, transactions, today, measure });
  const rows = showEqual ? allRows : allRows.filter((row) => !isEqualRow(row));
  const equalCount = allRows.length - rows.length;
  const max = Math.max(
    1,
    ...rows.flatMap((row) =>
      measure === "actual"
        ? [row.martin.actual, row.martin.budget, row.vibeke.actual, row.vibeke.budget]
        : [row.martin.budget, row.vibeke.budget],
    ),
  );
  const total = (person: Person) => allRows.reduce((sum, row) => sum + row[person][measure], 0);
  const totalDiff = total("martin") - total("vibeke");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-base font-semibold">Martin vs Vibeke: spending per month</h1>
        <div className="flex items-center gap-2">
          <HotkeyButton
            hotkey={SHOW_EQUAL_HOTKEY}
            size="sm"
            variant="ghost"
            aria-pressed={showEqual}
            onClick={() => {
              onViewChange({ ...view, equal: showEqual ? undefined : true });
            }}
          >
            {showEqual ? "Hide equal" : "Show equal"}
          </HotkeyButton>
          <SegmentedControl
            aria-label="Compare"
            options={MEASURE_OPTIONS}
            value={measure}
            onValueChange={setMeasure}
          />
          {isMobile ? undefined : <Kbd aria-hidden="true">{MEASURE_HOTKEY}</Kbd>}
        </div>
      </div>
      <div className="rounded-xl border bg-card px-3 py-2">
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="w-44 py-1.5 text-left font-normal">Category</th>
              <th className="py-1.5 pr-2.5 font-normal">
                <span className="flex items-center justify-end gap-1.5">
                  {OWNER_LABELS.martin}
                  <Swatch person="martin" />
                </span>
              </th>
              <th className="py-1.5 pl-2.5 font-normal">
                <span className="flex items-center gap-1.5">
                  <Swatch person="vibeke" />
                  {OWNER_LABELS.vibeke}
                </span>
              </th>
              <th className="w-32 py-1.5 text-right font-normal">Difference</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-muted-foreground">
                  {allRows.length === 0
                    ? "No spending categories."
                    : "Martin and Vibeke spend the same in every category."}
                </td>
              </tr>
            ) : undefined}
            {rows.map((row) => (
              <tr key={row.category.id} className="group border-t hover:bg-muted/50">
                <td className="relative truncate py-0 pr-3">
                  <button
                    type="button"
                    className="cursor-pointer rounded-sm text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => {
                      onDetailCategoryChange(row.category.id);
                    }}
                  >
                    {row.category.name}
                  </button>
                  <span className="ml-1.5 text-xs text-muted-foreground">
                    {row.category.parent}
                  </span>
                  <RowTooltip row={row} />
                </td>
                <td className="border-r border-muted-foreground/40 p-0">
                  <PersonBar person="martin" figures={row.martin} measure={measure} max={max} />
                </td>
                <td className="p-0">
                  <PersonBar person="vibeke" figures={row.vibeke} measure={measure} max={max} />
                </td>
                <td className="py-0 text-right">
                  <DiffText diff={row.diff} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 font-medium tabular-nums">
              <td className="py-1.5">Total</td>
              <td className="py-1.5 pr-2.5 text-right">{formatDkk(total("martin"))}</td>
              <td className="py-1.5 pl-2.5">{formatDkk(total("vibeke"))}</td>
              <td className="py-1.5 text-right">
                <DiffText diff={totalDiff} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>Fixed and variable categories, each person carrying half of joint spending.</span>
        <span>Sorted by {MEASURE_LABELS[measure].toLowerCase()} difference.</span>
        {equalCount === 0 ? undefined : (
          <span>
            {equalCount} equal {equalCount === 1 ? "category" : "categories"} hidden; totals include
            them.
          </span>
        )}
        {measure === "actual" ? (
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-0.5 rounded-full bg-foreground" /> Budget
          </span>
        ) : undefined}
      </p>
      <CategoryDetailDialog
        categoryId={detailCategoryId}
        categoryOrder={rows.map((row) => row.category.id)}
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
