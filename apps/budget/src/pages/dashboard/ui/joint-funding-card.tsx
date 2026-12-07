import { HotkeyButton, MoneyField, formatDkk } from "@web-monorepo/ui-lib";
import type { ReactNode } from "react";

import {
  DkkSchema,
  OWNER_LABELS,
  PERSONAL_OWNERS,
  setJointTransfers,
  useBudgetCollections,
} from "../../../entities/budget/index.ts";
import type { Category, JointTransfers } from "../../../entities/budget/index.ts";
import { jointFunding } from "../model/dashboard.ts";
import { Card } from "./card.tsx";

const SPLIT_EVENLY_HOTKEY = "E";
const ON_TARGET_TOLERANCE = 0.5;

export function JointFundingCard({
  categories,
  jointTransfers,
}: {
  categories: readonly Category[];
  jointTransfers: JointTransfers;
}) {
  const collections = useBudgetCollections();
  const { need, total, gap, evenSplit } = jointFunding({ categories, jointTransfers });

  return (
    <Card title="Joint accounts" subtitle="funded by monthly transfers">
      <dl className="text-sm tabular-nums">
        <Row label="Budgeted on joint accounts / mth">{formatDkk(need)}</Row>
        {PERSONAL_OWNERS.map((owner) => (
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
      {gap < -ON_TARGET_TOLERANCE ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <span>
            Transfers are <b>{formatDkk(-gap)}</b> short of the joint budget.
          </span>
          <HotkeyButton
            size="sm"
            variant="outline"
            hotkey={SPLIT_EVENLY_HOTKEY}
            onClick={() => {
              setJointTransfers({
                collections,
                transfers: PERSONAL_OWNERS.map((owner) => ({ owner, monthlyAmount: evenSplit })),
                message: `Transfers set to ${formatDkk(evenSplit)} each`,
              });
            }}
          >
            Split evenly: {formatDkk(evenSplit)} each
          </HotkeyButton>
        </div>
      ) : (
        <div className="mt-2 rounded-md bg-emerald-50 p-2 text-xs text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          Transfers cover the joint budget
          {gap > ON_TARGET_TOLERANCE ? ` with ${formatDkk(gap)} to spare` : ""}.
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        In Martin’s view, Vibeke’s transfer counts as money in (and vice versa). In Joint (all),
        transfers cancel out.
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
      className={
        strong
          ? "flex items-center justify-between gap-2 py-1 font-semibold"
          : "flex items-center justify-between gap-2 py-1 text-muted-foreground"
      }
    >
      <dt>{label}</dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}
