import type { HotkeyChord } from "@tanstack/react-hotkeys";
import type { ReactNode } from "react";

import { InboxCountBadge } from "../widgets/inbox/index.ts";

export const VIEWS = [
  { to: "/budget", label: "Budget", hotkey: "1" },
  { to: "/transactions", label: "Transactions", hotkey: "2" },
  { to: "/inbox", label: "To categorize", hotkey: "3", badge: <InboxCountBadge /> },
  { to: "/review", label: "Review", hotkey: "4" },
  { to: "/compare", label: "Martin vs Vibeke", hotkey: "5" },
] as const satisfies readonly {
  to: string;
  label: string;
  hotkey: HotkeyChord;
  badge?: ReactNode;
}[];
