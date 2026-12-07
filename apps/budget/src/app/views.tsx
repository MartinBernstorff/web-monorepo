import type { HotkeyChord } from "@tanstack/react-hotkeys";
import type { ReactNode } from "react";

import type { Scope } from "../entities/budget/index.ts";
import { BudgetPage } from "../pages/budget/index.ts";
import { DashboardPage } from "../pages/dashboard/index.ts";
import { InboxPage } from "../pages/inbox/index.ts";
import { TransactionsPage } from "../pages/transactions/index.ts";

export const VIEW_IDS = ["dashboard", "budget", "transactions", "inbox"] as const;
export type ViewId = (typeof VIEW_IDS)[number];

export const VIEWS = {
  dashboard: { label: "Dashboard", hotkey: "1", render: () => <DashboardPage /> },
  budget: { label: "Budget", hotkey: "2", render: (scope) => <BudgetPage scope={scope} /> },
  transactions: {
    label: "Transactions",
    hotkey: "3",
    render: (scope) => <TransactionsPage scope={scope} />,
  },
  inbox: { label: "To categorize", hotkey: "4", render: () => <InboxPage /> },
} as const satisfies Record<
  ViewId,
  { label: string; hotkey: HotkeyChord; render: (scope: Scope) => ReactNode }
>;
