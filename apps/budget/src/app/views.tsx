import type { HotkeyChord } from "@tanstack/react-hotkeys";
import type { ReactNode } from "react";

import type { BudgetableType, Scope } from "../entities/budget/index.ts";
import { BudgetPage } from "../pages/budget/index.ts";
import { DashboardPage } from "../pages/dashboard/index.ts";
import { InboxCountBadge, InboxPage } from "../pages/inbox/index.ts";
import { TransactionsPage } from "../pages/transactions/index.ts";

export const VIEW_IDS = ["dashboard", "budget", "transactions", "inbox"] as const;
export type ViewId = (typeof VIEW_IDS)[number];

export type AppLocation = { view: ViewId; budgetTypeFilter?: BudgetableType | undefined };

type ViewProps = {
  scope: Scope;
  location: AppLocation;
  navigate: (location: AppLocation) => void;
};

type View = {
  label: string;
  hotkey: HotkeyChord;
  render: (props: ViewProps) => ReactNode;
  badge?: ReactNode;
};

export const VIEWS: Record<ViewId, View> = {
  dashboard: {
    label: "Dashboard",
    hotkey: "1",
    render: ({ scope, navigate }) => (
      <DashboardPage
        scope={scope}
        onShowBudget={(budgetTypeFilter) => {
          navigate({ view: "budget", budgetTypeFilter });
        }}
        onShowInbox={() => {
          navigate({ view: "inbox" });
        }}
      />
    ),
  },
  budget: {
    label: "Budget",
    hotkey: "2",
    render: ({ scope, location }) => (
      <BudgetPage
        key={location.budgetTypeFilter ?? "all"}
        scope={scope}
        initialTypeFilter={location.budgetTypeFilter}
      />
    ),
  },
  transactions: {
    label: "Transactions",
    hotkey: "3",
    render: ({ scope }) => <TransactionsPage scope={scope} />,
  },
  inbox: {
    label: "To categorize",
    hotkey: "4",
    render: () => <InboxPage />,
    badge: <InboxCountBadge />,
  },
};
