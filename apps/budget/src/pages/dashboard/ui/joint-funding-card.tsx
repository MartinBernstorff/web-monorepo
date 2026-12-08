import { HotkeyButton, MoneyField, cn, formatDkk } from "@web-monorepo/ui-lib";
import type { ReactNode } from "react";

import {
  DkkSchema,
  OWNER_LABELS,
  PersonSchema,
  jointFunding,
  setJointTransfers,
  useBudgetCollections,
} from "../../../entities/budget/index.ts";
import type {
  Account,
  Category,
  IsoDate,
  JointTransfers,
  Transaction,
} from "../../../entities/budget/index.ts";
import { Card } from "./card.tsx";

const SPLIT_EVENLY_HOTKEY = "E";

export function JointFundingCard({
  categories,
  accounts,
  transactions,
  jointTransfers,
  today,
  window,
}: {
  categories: readonly Category[];
  accounts: readonly Account[];
  transactions: readonly Transaction[];
  jointTransfers: JointTransfers;
  today: IsoDate;
  window: { months: number; days: number };
}) {
  const collections = useBudgetCollections();
  const { need, total, gap, evenSplit } = jointFunding({
    categories,
    accounts,
    transactions,
    jointTransfers,
    today,
    window,
  });

  return (
    <Card title="Joint accounts" subtitle="funded by monthly transfers">
      <dl className="text-sm tabular-nums">
        <Row label="Spent from joint accounts / mth">{formatDkk(need)}</Row>
        {PersonSchema.options.map((owner) => (
          <Row key={owner} label={`${OWNER_LABELS[owner]} transfers`}>
            <MoneyField
              size="sm"
              className="w-24"
              aria-label={`${OWNER_LABELS[owner]}'s monthly transfer`}
              value={jointTransfers[owner]}
              onValueChange={(next) => {
                const monthlyAmount = DkkSchema.parse(Math.max(0, next));
                setJointTransfers({
                  collections,
                  transfers: [{ owner, monthlyAmount }],
                  message: `${OWNER_LABELS[owner]}'s monthly transfer → ${formatDkk(monthlyAmount)}`,
                });
              }}
            />
          </Row>
        ))}
        <Row label="Total in" strong>
          {formatDkk(total)}
        </Row>
      </dl>
      {gap < 0 ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <span>
            Transfers are <b>{formatDkk(-gap)}</b> short of joint spending.
          </span>
          <HotkeyButton
            size="sm"
            variant="outline"
            hotkey={SPLIT_EVENLY_HOTKEY}
            onClick={() => {
              setJointTransfers({
                collections,
                transfers: PersonSchema.options.map((owner) => ({
                  owner,
                  monthlyAmount: evenSplit,
                })),
                message: `Transfers set to ${formatDkk(evenSplit)} each`,
              });
            }}
          >
            Split evenly: {formatDkk(evenSplit)} each
          </HotkeyButton>
        </div>
      ) : (
        <div className="mt-2 rounded-md bg-emerald-50 p-2 text-xs text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          Transfers cover joint spending
          {gap > 0 ? ` with ${formatDkk(gap)} to spare` : ""}.
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        Martin’s and Vibeke’s views each own half of the joint accounts, so half of Vibeke’s
        transfer counts as money in for Martin and half of his own as money out (and vice versa). In
        Joint (all), transfers cancel out.
      </p>
    </Card>
  );
}

function Row({
  label,
  strong = false,
  children,
}: {
  label: string;
  strong?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 py-1",
        strong ? "font-semibold" : "text-muted-foreground",
      )}
    >
      <dt>{label}</dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}
