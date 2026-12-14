import {
  Button,
  HotkeyButton,
  cn,
  formatDkk,
  formatDkkSigned,
  formatIsoDate,
} from "@web-monorepo/ui-lib";
import { CheckIcon } from "lucide-react";
import { useState } from "react";

import {
  VarianceText,
  combineScenarios,
  jointTransferAmounts,
  markCategoryReviewed,
  useBudgetCollections,
  useCategories,
  useJointTransfers,
  useToday,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type { CategoryId, IsoDate, Scope } from "../../../entities/budget/index.ts";
import type {
  TransactionFilter,
  TransactionView,
} from "../../../features/transaction-table/index.ts";
import { CategoryDetailDialog } from "../../../widgets/category-detail/index.ts";
import type { ChartView } from "../../../widgets/category-detail/index.ts";
import { InboxTable } from "../../../widgets/inbox/index.ts";
import { buildBudgetRows } from "../model/budget-rows.ts";
import { ReviewStepSchema, reviewOrder, reviewSummary, startReview } from "../model/review.ts";
import type { ReviewStep, ReviewView } from "../model/review.ts";
import { SummaryOperator, SummaryValue } from "./summary-value.tsx";

const CONTINUE_HOTKEY = "Mod+Enter";

const STEP_LABELS = {
  inbox: "Categorize",
  categories: "Review categories",
  summary: "Summary",
} as const satisfies Record<ReviewStep, string>;

export function ReviewPage({
  scope,
  view,
  onViewChange,
  onShowTransactions,
  onDone,
}: {
  scope: Scope;
  view: ReviewView;
  onViewChange: (view: ReviewView) => void;
  onShowTransactions: (filter: TransactionFilter) => void;
  onDone: () => void;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const transactions = useTransactions();
  const today = useToday();
  const jointTransfers = jointTransferAmounts(useJointTransfers());
  const [start] = useState(() => startReview({ categories, transactions }));
  const [frozenOrder, setFrozenOrder] = useState<CategoryId[]>();
  const step = view.step ?? "inbox";

  const rows = buildBudgetRows({
    combined: combineScenarios({ categories, scenarios: [], inputs: [], lines: [] }),
    transactions,
    scope,
    today,
    showArchived: false,
  });
  const order = frozenOrder ?? reviewOrder(rows);
  const reviewed = new Set(
    categories.filter((category) => category.lastReviewed === today).map((category) => category.id),
  );

  const goTo = (next: ReviewStep, category?: CategoryId) => {
    if (next !== "inbox" && frozenOrder === undefined) {
      setFrozenOrder(order);
    }
    const opened = categories.find((candidate) => candidate.id === category);
    if (opened !== undefined) {
      markCategoryReviewed({ collections, category: opened, date: today });
    }
    onViewChange({ step: next === "inbox" ? undefined : next, category });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <nav aria-label="Review steps" className="flex items-center gap-1 text-sm">
        {ReviewStepSchema.options.map((option, index) => (
          <Button
            key={option}
            size="sm"
            variant={option === step ? "secondary" : "ghost"}
            aria-current={option === step ? "step" : undefined}
            onClick={() => {
              goTo(option);
            }}
          >
            {index + 1}. {STEP_LABELS[option]}
          </Button>
        ))}
      </nav>

      {step === "inbox" ? (
        <InboxStep
          onContinue={() => {
            goTo("categories", order[0]);
          }}
        />
      ) : undefined}

      {step === "categories" ? (
        <CategoriesStep
          scope={scope}
          order={order}
          rows={rows}
          reviewed={reviewed}
          openCategory={view.category}
          onOpenCategory={(category) => {
            goTo("categories", category);
          }}
          onCloseCategory={() => {
            goTo("categories");
          }}
          onFinish={() => {
            goTo("summary");
          }}
          onShowTransactions={onShowTransactions}
        />
      ) : undefined}

      {step === "summary" ? (
        <SummaryStep
          summary={reviewSummary({
            start,
            categories,
            transactions,
            scope,
            jointTransfers,
          })}
          reviewedCount={order.filter((id) => reviewed.has(id)).length}
          totalCount={order.length}
          onDone={onDone}
        />
      ) : undefined}
    </div>
  );
}

function InboxStep({ onContinue }: { onContinue: () => void }) {
  const [tableView, setTableView] = useState<TransactionView>({});
  const remaining = useTransactions().filter(
    (transaction) => transaction.categoryId === null,
  ).length;
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {remaining === 0
            ? "Everything is categorized."
            : `${remaining} ${remaining === 1 ? "transaction" : "transactions"} to categorize before the categories are reviewed.`}
        </p>
        <HotkeyButton
          hotkey={CONTINUE_HOTKEY}
          variant={remaining === 0 ? "default" : "outline"}
          onClick={onContinue}
        >
          {remaining === 0 ? "Review categories" : "Skip to categories"}
        </HotkeyButton>
      </header>
      <InboxTable view={tableView} onViewChange={setTableView} />
    </>
  );
}

function CategoriesStep({
  scope,
  order,
  rows,
  reviewed,
  openCategory,
  onOpenCategory,
  onCloseCategory,
  onFinish,
  onShowTransactions,
}: {
  scope: Scope;
  order: readonly CategoryId[];
  rows: ReturnType<typeof buildBudgetRows>;
  reviewed: ReadonlySet<CategoryId>;
  openCategory: CategoryId | undefined;
  onOpenCategory: (category: CategoryId) => void;
  onCloseCategory: () => void;
  onFinish: () => void;
  onShowTransactions: (filter: TransactionFilter) => void;
}) {
  const [tableView, setTableView] = useState<TransactionView>({});
  const [chartView, setChartView] = useState<ChartView>({});
  const rowById = new Map(rows.map((row) => [row.category.id, row]));
  const nextUnreviewed = order.find((id) => !reviewed.has(id));
  const open = (category: CategoryId) => {
    setTableView({});
    setChartView({});
    onOpenCategory(category);
  };

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Ordered by how far actual is from budget. {order.filter((id) => reviewed.has(id)).length}{" "}
          of {order.length} reviewed today.
        </p>
        <HotkeyButton
          hotkey={CONTINUE_HOTKEY}
          onClick={() => {
            if (nextUnreviewed === undefined) {
              onFinish();
            } else {
              open(nextUnreviewed);
            }
          }}
        >
          {nextUnreviewed === undefined ? "Show summary" : "Review next category"}
        </HotkeyButton>
      </header>
      <div className="overflow-y-auto rounded-xl border bg-card">
        <table className="w-full border-collapse text-sm tabular-nums">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="w-8 px-3 py-2 font-medium">
                <span className="sr-only">Reviewed</span>
              </th>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 text-right font-medium">Budget / mth</th>
              <th className="px-3 py-2 text-right font-medium">Actual / mth</th>
              <th className="px-3 py-2 font-medium">Variance</th>
              <th className="px-3 py-2 font-medium">Last reviewed</th>
            </tr>
          </thead>
          <tbody>
            {order.flatMap((id) => {
              const row = rowById.get(id);
              if (row === undefined) {
                return [];
              }
              const isReviewed = reviewed.has(id);
              return [
                <tr key={id} className={cn("border-b last:border-0", isReviewed && "opacity-60")}>
                  <td className="px-3 py-1.5 text-muted-foreground">
                    {isReviewed ? (
                      <CheckIcon aria-label="Reviewed" className="size-4" />
                    ) : undefined}
                  </td>
                  <td className="px-3 py-1.5">
                    <button
                      type="button"
                      className="cursor-pointer rounded-sm text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => {
                        open(id);
                      }}
                    >
                      {row.category.name}
                    </button>{" "}
                    <span className="text-xs text-muted-foreground">{row.category.parent}</span>
                  </td>
                  <td className="px-3 py-1.5 text-right">{formatDkk(row.budget)}</td>
                  <td className="px-3 py-1.5 text-right">{formatDkk(row.actual)}</td>
                  <td className="px-3 py-1.5">
                    <VarianceText actual={row.actual} budget={row.budget} badness={row.badness} />
                  </td>
                  <td className="px-3 py-1.5 text-xs whitespace-nowrap text-muted-foreground">
                    <LastReviewed date={row.category.lastReviewed} />
                  </td>
                </tr>,
              ];
            })}
          </tbody>
        </table>
      </div>
      <CategoryDetailDialog
        categoryId={openCategory}
        categoryOrder={order}
        scope={scope}
        onOpenCategory={open}
        onClose={onCloseCategory}
        onShowTransactions={onShowTransactions}
        tableView={tableView}
        onTableViewChange={setTableView}
        chartView={chartView}
        onChartViewChange={setChartView}
        onFinishReview={onFinish}
      />
    </>
  );
}

function SummaryStep({
  summary,
  reviewedCount,
  totalCount,
  onDone,
}: {
  summary: ReturnType<typeof reviewSummary>;
  reviewedCount: number;
  totalCount: number;
  onDone: () => void;
}) {
  const { plannedBefore, plannedAfter } = summary;
  return (
    <>
      <section aria-label="Review totals" className="flex flex-wrap rounded-xl border bg-card">
        <SummaryValue label="Transactions categorized">{summary.categorized}</SummaryValue>
        <SummaryValue label="Still uncategorized">{summary.stillUncategorized}</SummaryValue>
        <SummaryValue label="Categories reviewed">
          {reviewedCount} of {totalCount}
        </SummaryValue>
        <SummaryValue label="Budgets changed">{summary.budgetChanges.length}</SummaryValue>
      </section>

      <section
        aria-label="Budgeted cashflow"
        className="flex flex-wrap items-center rounded-xl border bg-card"
      >
        <SummaryValue label="Budgeted consumption before">
          {formatDkk(plannedBefore.consumption)}
        </SummaryValue>
        <SummaryOperator>→</SummaryOperator>
        <SummaryValue label="After">{formatDkk(plannedAfter.consumption)}</SummaryValue>
        <SummaryValue label="Budgeted cashflow / mth before">
          {formatDkkSigned(plannedBefore.cashflow)}
        </SummaryValue>
        <SummaryOperator>→</SummaryOperator>
        <SummaryValue label="After">
          <span className={cn(plannedAfter.cashflow < 0 && "text-destructive-foreground")}>
            {formatDkkSigned(plannedAfter.cashflow)}
          </span>
        </SummaryValue>
      </section>

      {summary.budgetChanges.length === 0 ? (
        <p className="text-sm text-muted-foreground">No budgets changed.</p>
      ) : (
        <div className="rounded-xl border bg-card">
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">Category</th>
                <th className="px-3 py-2 text-right font-medium">Before</th>
                <th className="px-3 py-2 text-right font-medium">After</th>
                <th className="px-3 py-2 text-right font-medium">Change</th>
              </tr>
            </thead>
            <tbody>
              {summary.budgetChanges.map(({ category, from, to }) => (
                <tr key={category.id} className="border-b last:border-0">
                  <td className="px-3 py-1.5">{category.name}</td>
                  <td className="px-3 py-1.5 text-right">{formatDkk(from)}</td>
                  <td className="px-3 py-1.5 text-right">{formatDkk(to)}</td>
                  <td className="px-3 py-1.5 text-right">{formatDkkSigned(to - from)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex justify-end">
        <HotkeyButton hotkey={CONTINUE_HOTKEY} onClick={onDone}>
          Done
        </HotkeyButton>
      </div>
    </>
  );
}

function LastReviewed({ date }: { date: IsoDate | undefined }) {
  return date === undefined ? "Never" : formatIsoDate(date);
}
