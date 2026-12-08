import { useHotkey } from "@tanstack/react-hotkeys";
import {
  HotkeyButton,
  Kbd,
  SegmentedControl,
  formatDkk,
  formatDkkSigned,
  useIsMobile,
} from "@web-monorepo/ui-lib";
import type { ReactNode } from "react";
import { useState } from "react";

import {
  SCOPE_NOTES,
  VarianceBar,
  VarianceText,
  actualFlows,
  addDays,
  budgetFlows,
  amountInScope,
  jointTransferAmounts,
  useAccounts,
  useCategories,
  useJointTransfers,
  useToday,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type { BudgetableType, CategoryId, Scope } from "../../../entities/budget/index.ts";
import type { TransactionFilter } from "../../../features/transaction-table/index.ts";
import { CategoryDetailDialog } from "../../../widgets/category-detail/index.ts";
import {
  AVERAGING_WINDOWS,
  AveragingWindowSchema,
  biggestVariances,
  buildPlan,
  formatDkkShort,
} from "../model/dashboard.ts";
import type { AveragingWindow } from "../model/dashboard.ts";
import { netWorthHistory, totalsAt } from "../model/net-worth.ts";
import { AccountsCard } from "./accounts-card.tsx";
import { Card } from "./card.tsx";
import { JointFundingCard } from "./joint-funding-card.tsx";
import { NetWorthChart } from "./net-worth-chart.tsx";

const NEXT_WINDOW_HOTKEY = "W";
const ADJUST_BUDGETS_HOTKEY = "B";
const CATEGORIZE_HOTKEY = "U";

const WINDOW_OPTIONS = AveragingWindowSchema.options.map((value) => ({
  value,
  label: AVERAGING_WINDOWS[value].label,
}));

function nextWindow(current: AveragingWindow) {
  const options = AveragingWindowSchema.options;
  return options[(options.indexOf(current) + 1) % options.length] ?? current;
}

export function DashboardPage({
  scope,
  onShowBudget,
  onShowInbox,
  onShowTransactions,
  detailCategoryId,
  onDetailCategoryChange,
}: {
  scope: Scope;
  onShowBudget: (typeFilter?: BudgetableType) => void;
  onShowInbox: () => void;
  onShowTransactions: (filter: TransactionFilter) => void;
  detailCategoryId: CategoryId | undefined;
  onDetailCategoryChange: (categoryId?: CategoryId) => void;
}) {
  const categories = useCategories();
  const accounts = useAccounts();
  const transactions = useTransactions();
  const today = useToday();
  const isMobile = useIsMobile();
  const [windowId, setWindowId] = useState<AveragingWindow>("3m");

  useHotkey(NEXT_WINDOW_HOTKEY, () => {
    setWindowId(nextWindow(windowId));
  });

  const averaging = AVERAGING_WINDOWS[windowId];
  const actual = actualFlows({
    categories,
    transactions,
    scope,
    today,
    window: averaging,
  });
  const jointTransfers = jointTransferAmounts(useJointTransfers());
  const budget = budgetFlows({ categories, scope, jointTransfers });
  const categoryTypes = new Map(categories.map((category) => [category.id, category.type]));
  const history = { accounts, scope, transactions, categoryTypes, today };
  const now = totalsAt({ ...history, date: today });
  const then = totalsAt({ ...history, date: addDays(today, -averaging.days) });
  const netWorthPoints = netWorthHistory(history);
  const plan = buildPlan({ actual, budget, scope });
  const variances = biggestVariances({
    categories,
    transactions,
    scope,
    today,
  });
  const uncategorized = transactions.flatMap((transaction) => {
    const amount = amountInScope(transaction, scope);
    return transaction.categoryId === null && amount !== undefined ? [amount] : [];
  });

  const hotkeyHint = (hotkey: string) =>
    isMobile ? undefined : <Kbd aria-hidden="true">{hotkey}</Kbd>;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {SCOPE_NOTES[scope]} Averages per month over the selected window, against the budget.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <SegmentedControl
            aria-label="Averaging window"
            options={WINDOW_OPTIONS}
            value={windowId}
            onValueChange={setWindowId}
          />
          {hotkeyHint(NEXT_WINDOW_HOTKEY)}
        </div>
      </header>

      <section
        aria-label="Key figures"
        className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-3"
      >
        <Tile label="Liquidity" value={formatDkk(now.liquidity)}>
          {formatDkkSigned(now.liquidity - then.liquidity)} over {averaging.label}
        </Tile>
        <Tile label="Cashflow / mth" value={formatDkkSigned(actual.cashflow)}>
          <VersusBudget actual={actual.cashflow} budget={budget.cashflow} higherIsBetter />
          <div>in − consumption − net worth Δ</div>
        </Tile>
        <Tile label="Net worth change / mth" value={formatDkk(actual.netWorthChange)}>
          <VersusBudget
            actual={actual.netWorthChange}
            budget={budget.netWorthChange}
            higherIsBetter
          />
          <div>
            savings {formatDkk(actual.saving)} · debt {formatDkk(actual.debt)}
          </div>
        </Tile>
        <Tile label="Consumption / mth" value={formatDkk(actual.consumption)}>
          <VersusBudget
            actual={actual.consumption}
            budget={budget.consumption}
            higherIsBetter={false}
          />
          <div>
            fixed {formatDkk(actual.fixed)} · variable {formatDkk(actual.variable)}
          </div>
        </Tile>
        <Tile label="Net worth" value={formatDkkShort(now.netWorth)}>
          {formatDkkSigned(now.netWorth - then.netWorth)} over {averaging.label}
        </Tile>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Card title="Monthly plan" subtitle={`budget vs. ${averaging.label} average`}>
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-1 py-1.5 font-medium">
                  <span className="sr-only">Flow</span>
                </th>
                <th className="px-1 py-1.5 text-right font-medium">Budget</th>
                <th className="px-1 py-1.5 text-right font-medium">Actual</th>
                <th colSpan={2} className="px-1 py-1.5 font-medium">
                  Variance
                </th>
              </tr>
            </thead>
            <tbody>
              {plan.rows.map((row) => {
                const { type } = row;
                return (
                  <tr
                    key={row.label}
                    className="border-b border-border/50 has-[button]:hover:bg-muted/60"
                  >
                    <td className="px-1 py-1.5">
                      {type === undefined ? (
                        row.label
                      ) : (
                        <button
                          type="button"
                          className="cursor-pointer rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={() => {
                            onShowBudget(type);
                          }}
                        >
                          {row.label}
                        </button>
                      )}
                    </td>
                    <td className="px-1 py-1.5 text-right">{formatDkk(row.budget)}</td>
                    <td className="px-1 py-1.5 text-right">{formatDkk(row.actual)}</td>
                    <td className="px-1 py-1.5">
                      <VarianceBar
                        diff={row.actual - row.budget}
                        badness={row.badness}
                        maxAbs={plan.maxAbsDiff}
                      />
                    </td>
                    <td className="px-1 py-1.5">
                      <VarianceText diff={row.actual - row.budget} badness={row.badness} compact />
                    </td>
                  </tr>
                );
              })}
              <tr className="font-semibold">
                <td className="px-1 py-1.5">{plan.total.label}</td>
                <td className="px-1 py-1.5 text-right">{formatDkkSigned(plan.total.budget)}</td>
                <td className="px-1 py-1.5 text-right">{formatDkkSigned(plan.total.actual)}</td>
                <td className="px-1 py-1.5">
                  <VarianceBar
                    diff={plan.total.actual - plan.total.budget}
                    badness={plan.total.badness}
                    maxAbs={plan.maxAbsDiff}
                  />
                </td>
                <td className="px-1 py-1.5">
                  <VarianceText
                    diff={plan.total.actual - plan.total.budget}
                    badness={plan.total.badness}
                    compact
                  />
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted-foreground">
            Transfers between accounts in the view cancel out. Click a row to review its categories.
          </p>
        </Card>
        <JointFundingCard
          categories={categories}
          accounts={accounts}
          transactions={transactions}
          jointTransfers={jointTransfers}
          today={today}
          window={averaging}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Card title="Net worth" subtitle="month-end, last 24 months">
          <NetWorthChart points={netWorthPoints} />
        </Card>
        <Card title="Biggest variances" subtitle="per mth, each on its own horizon">
          {variances.length === 0 ? (
            <p className="py-2 text-sm text-muted-foreground">Everything is on budget.</p>
          ) : (
            <ul>
              {variances.map(({ category, horizonLabel, diff, badness }) => (
                <li key={category.id} className="border-b border-border/50 last:border-0">
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-md px-1 py-1.5 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => {
                      onDetailCategoryChange(category.id);
                    }}
                  >
                    <span>
                      <span className="block">{category.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {category.parent} · {horizonLabel.toLowerCase()}
                      </span>
                    </span>
                    <VarianceText diff={diff} badness={badness} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <HotkeyButton
            hotkey={ADJUST_BUDGETS_HOTKEY}
            size="sm"
            variant="outline"
            className="mt-2.5"
            onClick={() => {
              onShowBudget();
            }}
          >
            Adjust budgets
          </HotkeyButton>
        </Card>
      </div>

      <AccountsCard accounts={accounts} scope={scope} netWorth={now.netWorth} />

      {uncategorized.length === 0 ? undefined : (
        <div className="flex flex-wrap items-center gap-3.5 text-xs text-muted-foreground">
          <span>
            {uncategorized.length === 1 ? "1 transaction" : `${uncategorized.length} transactions`}{" "}
            ({formatDkk(uncategorized.reduce((total, amount) => total + amount, 0))}) in this view
            are uncategorized and not counted.
          </span>
          <HotkeyButton
            hotkey={CATEGORIZE_HOTKEY}
            size="sm"
            variant="outline"
            onClick={onShowInbox}
          >
            Categorize
          </HotkeyButton>
        </div>
      )}
      <CategoryDetailDialog
        categoryId={detailCategoryId}
        categoryOrder={variances.map((variance) => variance.category.id)}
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

function Tile({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-3.5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1.5 text-xl font-semibold tracking-tight whitespace-nowrap tabular-nums">
        {value}
      </div>
      <div className="mt-1 text-xs leading-relaxed text-muted-foreground">{children}</div>
    </div>
  );
}

function VersusBudget({
  actual,
  budget,
  higherIsBetter,
}: {
  actual: number;
  budget: number;
  higherIsBetter: boolean;
}) {
  return (
    <div>
      Budget {formatDkk(budget)} ·{" "}
      <VarianceText
        diff={actual - budget}
        badness={higherIsBetter ? budget - actual : actual - budget}
        compact
      />
    </div>
  );
}
