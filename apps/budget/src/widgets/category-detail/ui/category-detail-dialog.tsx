import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Button,
  Dialog,
  DialogDescription,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
  Kbd,
  MoneyField,
  NativeSelect,
  cn,
  formatDkk,
  useIsMobile,
} from "@web-monorepo/ui-lib";
import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import {
  BUDGETABLE_TYPES,
  BudgetableTypeSchema,
  CATEGORY_TYPE_LABELS,
  CategorySelect,
  DkkSchema,
  HORIZONS,
  HorizonSchema,
  OWNER_LABELS,
  OwnerTag,
  SCOPE_LABELS,
  VarianceText,
  accountOwnerMap,
  actualFor,
  addDays,
  badness,
  budgetFor,
  isAccountInScope,
  ownersInScope,
  recategorizeTransactions,
  setCategoryBudget,
  setCategoryHorizon,
  setCategoryType,
  useAccounts,
  useBudgetCollections,
  useCategories,
  useToday,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type {
  Account,
  AccountId,
  Category,
  CategoryId,
  Owner,
  Scope,
  Transaction,
  TransactionId,
} from "../../../entities/budget/index.ts";
import { formatIsoDate } from "../../../shared/lib/date.ts";
import { monthlyHistory, roundBudget } from "../model/history.ts";
import { HistoryChart } from "./history-chart.tsx";

const BULK_MOVE_HOTKEY = "M";
const USE_AVERAGE_HOTKEYS = {
  martin: "1",
  vibeke: "2",
  joint: "3",
} as const satisfies Record<Owner, HotkeyChord>;
const HISTORY_MONTHS = 24;
const MAX_EARLIER_ROWS = 40;

function keepDialogOpenOnEscape(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === "Escape") {
    event.stopPropagation();
  }
}

export function CategoryDetailDialog({
  categoryId,
  scope,
  onClose,
}: {
  categoryId: CategoryId | undefined;
  scope: Scope;
  onClose: () => void;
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
      <DialogPopup showCloseButton={false} className="max-w-4xl">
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
              onClose={onClose}
            />
          </HotkeysProvider>
        )}
      </DialogPopup>
    </Dialog>
  );
}

function CategoryDetail({
  category,
  scope,
  onClose,
}: {
  category: Category;
  scope: Scope;
  onClose: () => void;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const accounts = useAccounts();
  const transactions = useTransactions();
  const today = useToday();
  const isMobile = useIsMobile();
  const [selected, setSelected] = useState<ReadonlySet<TransactionId>>(new Set());
  const bulkMoveRef = useRef<HTMLSelectElement>(null);

  const owners = ownersInScope(scope);
  const accountOwners = accountOwnerMap(accounts);
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const horizon = HORIZONS[category.horizon];
  const horizonFrom = addDays(today, -horizon.days);
  const actualOf = (forOwners: typeof owners, window: { months: number; days: number } = horizon) =>
    actualFor({ category, transactions, accountOwners, owners: forOwners, today, window });

  const inScope = transactions.filter((transaction) => {
    const account = accountById.get(transaction.accountId);
    return (
      transaction.categoryId === category.id &&
      account !== undefined &&
      isAccountInScope(account, scope)
    );
  });
  const inHorizon = inScope.filter((transaction) => transaction.date > horizonFrom);
  const earlier = inScope
    .filter((transaction) => transaction.date <= horizonFrom)
    .slice(0, MAX_EARLIER_ROWS);
  const selectedRows = inScope.filter((transaction) => selected.has(transaction.id));

  const totalBudget = budgetFor(category, owners);
  const totalActual = actualOf(owners);
  const history = monthlyHistory({
    category,
    transactions,
    accountOwners,
    owners,
    today,
    months: HISTORY_MONTHS,
  });

  useHotkey(
    BULK_MOVE_HOTKEY,
    () => {
      bulkMoveRef.current?.focus();
    },
    { enabled: selectedRows.length > 0 },
  );

  const toggleRows = (rows: readonly Transaction[], isSelected: boolean) => {
    const next = new Set(selected);
    for (const row of rows) {
      if (isSelected) {
        next.add(row.id);
      } else {
        next.delete(row.id);
      }
    }
    setSelected(next);
  };

  const tableProps = {
    categories,
    accountById,
    selected,
    onToggle: toggleRows,
    onRecategorize: (transaction: Transaction, target: Category | null) => {
      toggleRows([transaction], false);
      recategorizeTransactions({ collections, transactions: [transaction], category: target });
    },
  };

  return (
    <>
      <header className="flex items-start justify-between gap-3 border-b px-6 pt-5 pb-4">
        <div>
          <DialogDescription>
            {category.parent} · {SCOPE_LABELS[scope]}
          </DialogDescription>
          <DialogTitle className="mt-1 text-2xl">{category.name}</DialogTitle>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
            <label className="flex items-center gap-1.5">
              Type
              <NativeSelect
                size="sm"
                value={category.type}
                onChange={(event) => {
                  setCategoryType({
                    collections,
                    category,
                    type: BudgetableTypeSchema.parse(event.currentTarget.value),
                  });
                }}
              >
                {BUDGETABLE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {CATEGORY_TYPE_LABELS[type]}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <label className="flex items-center gap-1.5">
              Horizon
              <NativeSelect
                size="sm"
                value={category.horizon}
                onChange={(event) => {
                  setCategoryHorizon({
                    collections,
                    category,
                    horizon: HorizonSchema.parse(event.currentTarget.value),
                  });
                }}
              >
                {HorizonSchema.options.map((option) => (
                  <option key={option} value={option}>
                    {HORIZONS[option].label}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <span>Actual is the {horizon.label.toLowerCase()} average per month</span>
          </div>
        </div>
        <Button variant="outline" aria-keyshortcuts="Escape" onClick={onClose}>
          Close
          {isMobile ? undefined : <Kbd aria-hidden="true">Esc</Kbd>}
        </Button>
      </header>

      <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-6 pt-4 pb-6">
        <table className="w-full border-collapse text-sm tabular-nums">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="px-1 py-1.5 font-medium">Paid from</th>
              <th className="px-1 py-1.5 text-right font-medium">Budget / mth</th>
              <th className="px-1 py-1.5 text-right font-medium">Actual / mth</th>
              <th className="px-1 py-1.5 font-medium">Variance</th>
              <th className="px-1 py-1.5">
                <span className="sr-only">Suggestion</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {owners.map((owner) => {
              const budget = category.budgets[owner];
              const actual = actualOf([owner]);
              const twelveMonthAverage = roundBudget(actualOf([owner], HORIZONS["1y"]));
              return (
                <tr key={owner} className="border-b border-border/50">
                  <td className="px-1 py-1.5">
                    <OwnerTag owner={owner} />{" "}
                    <span className="text-xs text-muted-foreground">accounts</span>
                  </td>
                  <td className="px-1 py-1.5 text-right">
                    <MoneyField
                      size="sm"
                      className="ml-auto w-24"
                      aria-label={`${OWNER_LABELS[owner]} budget for ${category.name}`}
                      value={budget}
                      onKeyDown={keepDialogOpenOnEscape}
                      onValueChange={(next) => {
                        setCategoryBudget({
                          collections,
                          category,
                          owner,
                          budget: DkkSchema.parse(next),
                        });
                      }}
                    />
                  </td>
                  <td className="px-1 py-1.5 text-right">{formatDkk(actual)}</td>
                  <td className="px-1 py-1.5">
                    <VarianceText
                      diff={actual - budget}
                      badness={badness(category.type, actual, budget)}
                      compact
                    />
                  </td>
                  <td className="px-1 py-1.5 text-right">
                    {twelveMonthAverage === budget ? undefined : (
                      <HotkeyButton
                        hotkey={USE_AVERAGE_HOTKEYS[owner]}
                        size="sm"
                        variant="outline"
                        aria-label={`Use ${OWNER_LABELS[owner]} 12-mth avg · ${formatDkk(twelveMonthAverage)}`}
                        onClick={() => {
                          setCategoryBudget({
                            collections,
                            category,
                            owner,
                            budget: twelveMonthAverage,
                          });
                        }}
                      >
                        Use 12-mth avg · {formatDkk(twelveMonthAverage)}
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
                  diff={totalActual - totalBudget}
                  badness={badness(category.type, totalActual, totalBudget)}
                  compact
                />
              </td>
            </tr>
          </tbody>
        </table>

        <figure>
          <figcaption className="mb-1 flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-blue-300" />
              {category.type === "income" ? "Received" : "Spent"} per month
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-3 bg-foreground" />
              Budget
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.75 w-3 bg-chart-2" />
              {horizon.label} average
            </span>
          </figcaption>
          <HistoryChart
            history={history}
            budget={totalBudget}
            horizonAverage={totalActual}
            horizonMonths={horizon.months}
          />
        </figure>

        <section aria-label="Transactions">
          <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              In the {horizon.label.toLowerCase()} horizon{" "}
              <span className="font-normal text-muted-foreground">
                · since {formatIsoDate(horizonFrom)} · {inHorizon.length} rows
              </span>
            </h2>
            <div
              className={cn(
                "flex items-center gap-2 text-sm",
                selectedRows.length === 0 && "invisible",
              )}
            >
              <label className="flex items-center gap-2">
                {selectedRows.length} selected · Move to
                <CategorySelect
                  ref={bulkMoveRef}
                  size="sm"
                  aria-keyshortcuts={BULK_MOVE_HOTKEY}
                  categories={categories}
                  value={category.id}
                  disabled={selectedRows.length === 0}
                  onCategoryChange={(target) => {
                    recategorizeTransactions({
                      collections,
                      transactions: selectedRows,
                      category: target,
                    });
                    setSelected(new Set());
                  }}
                />
              </label>
              {isMobile ? undefined : <Kbd aria-hidden="true">{BULK_MOVE_HOTKEY}</Kbd>}
            </div>
          </div>
          <DetailTransactionTable label="In horizon" rows={inHorizon} {...tableProps} />
          {earlier.length === 0 ? undefined : (
            <>
              <h2 className="mt-4 mb-2 text-sm font-semibold">Earlier</h2>
              <DetailTransactionTable label="Earlier" rows={earlier} {...tableProps} />
            </>
          )}
        </section>
      </div>
    </>
  );
}

function DetailTransactionTable({
  label,
  rows,
  categories,
  accountById,
  selected,
  onToggle,
  onRecategorize,
}: {
  label: string;
  rows: readonly Transaction[];
  categories: readonly Category[];
  accountById: ReadonlyMap<AccountId, Account>;
  selected: ReadonlySet<TransactionId>;
  onToggle: (rows: readonly Transaction[], isSelected: boolean) => void;
  onRecategorize: (transaction: Transaction, category: Category | null) => void;
}) {
  if (rows.length === 0) {
    return <p className="py-3 text-sm text-muted-foreground">No transactions.</p>;
  }
  const allSelected = rows.every((row) => selected.has(row.id));
  return (
    <table aria-label={label} className="w-full border-collapse text-sm tabular-nums">
      <thead>
        <tr className="border-b text-left text-xs text-muted-foreground">
          <th className="w-7 px-1 py-1.5">
            <input
              type="checkbox"
              aria-label={`Select all ${label.toLowerCase()}`}
              checked={allSelected}
              onChange={(event) => {
                onToggle(rows, event.currentTarget.checked);
              }}
            />
          </th>
          <th className="px-1 py-1.5 font-medium">Date</th>
          <th className="px-1 py-1.5 font-medium">Description</th>
          <th className="px-1 py-1.5 font-medium">Account</th>
          <th className="px-1 py-1.5 text-right font-medium">Amount</th>
          <th className="px-1 py-1.5 font-medium">Category</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((transaction) => {
          const account = accountById.get(transaction.accountId);
          return (
            <tr key={transaction.id} className="border-b border-border/50 last:border-0">
              <td className="px-1 py-1">
                <input
                  type="checkbox"
                  aria-label={`Select ${transaction.description} on ${formatIsoDate(transaction.date)}`}
                  checked={selected.has(transaction.id)}
                  onChange={(event) => {
                    onToggle([transaction], event.currentTarget.checked);
                  }}
                />
              </td>
              <td className="px-1 py-1 whitespace-nowrap text-muted-foreground">
                {formatIsoDate(transaction.date)}
              </td>
              <td className="px-1 py-1">{transaction.description}</td>
              <td className="px-1 py-1 whitespace-nowrap text-muted-foreground">
                {account?.name}{" "}
                {account === undefined ? undefined : <OwnerTag owner={account.owner} />}
              </td>
              <td
                className={cn(
                  "px-1 py-1 text-right whitespace-nowrap",
                  transaction.amount < 0 && "text-success-foreground",
                )}
              >
                {formatDkk(-transaction.amount)}
              </td>
              <td className="px-1 py-1">
                <CategorySelect
                  aria-label={`Category for ${transaction.description}`}
                  variant="ghost"
                  size="sm"
                  categories={categories}
                  value={transaction.categoryId}
                  onCategoryChange={(target) => {
                    onRecategorize(transaction, target);
                  }}
                />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
