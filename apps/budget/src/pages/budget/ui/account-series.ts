import type { HotkeyChord } from "@tanstack/react-hotkeys";

import type { Account, AccountId } from "../../../entities/budget/index.ts";
import { accountsByTotal } from "../model/history.ts";
import type { monthlyHistory } from "../model/history.ts";

const SLOTS = [
  { fill: "fill-blue-400", swatch: "bg-blue-400", hotkey: "Shift+1" },
  { fill: "fill-orange-400", swatch: "bg-orange-400", hotkey: "Shift+2" },
  { fill: "fill-violet-400", swatch: "bg-violet-400", hotkey: "Shift+3" },
  { fill: "fill-rose-400", swatch: "bg-rose-400", hotkey: "Shift+4" },
  { fill: "fill-amber-400", swatch: "bg-amber-400", hotkey: "Shift+5" },
  { fill: "fill-lime-500", swatch: "bg-lime-500", hotkey: "Shift+6" },
  { fill: "fill-sky-700", swatch: "bg-sky-700", hotkey: "Shift+7" },
] as const satisfies readonly { fill: string; swatch: string; hotkey: HotkeyChord }[];
const OTHER_COLOR = { fill: "fill-zinc-400", swatch: "bg-zinc-400" } as const;

type Month = ReturnType<typeof monthlyHistory>[number];

function positive(amount: number | undefined) {
  return Math.max(amount ?? 0, 0);
}

export function accountSeries(
  history: ReturnType<typeof monthlyHistory>,
  accountById: ReadonlyMap<AccountId, Account>,
) {
  const ranked = accountsByTotal(history);
  const needsOther =
    ranked.length > SLOTS.length ||
    history.some((month) =>
      [...month.byAccount].some(([accountId, amount]) => amount > 0 && !ranked.includes(accountId)),
    );
  const named = ranked.slice(0, needsOther ? SLOTS.length - 1 : SLOTS.length);
  const namedSet = new Set(named);
  const entries = [
    ...named.map((accountId) => ({
      key: accountId,
      label: accountById.get(accountId)?.name ?? accountId,
      owner: accountById.get(accountId)?.owner,
      isOther: false,
      matches: (candidate: AccountId) => candidate === accountId,
      amountIn: (month: Month) => positive(month.byAccount.get(accountId)),
    })),
    ...(needsOther
      ? [
          {
            key: "other",
            label: "Other accounts",
            owner: undefined,
            isOther: true,
            matches: (candidate: AccountId) => !namedSet.has(candidate),
            amountIn: (month: Month) =>
              [...month.byAccount]
                .filter(([accountId]) => !namedSet.has(accountId))
                .reduce((sum, [, amount]) => sum + positive(amount), 0),
          },
        ]
      : []),
  ];
  return SLOTS.flatMap((slot, index) => {
    const entry = entries[index];
    return entry === undefined
      ? []
      : [{ ...entry, color: entry.isOther ? OTHER_COLOR : slot, hotkey: slot.hotkey }];
  });
}

export type AccountSeries = ReturnType<typeof accountSeries>[number];
