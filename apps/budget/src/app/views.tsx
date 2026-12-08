import type { HotkeyChord } from "@tanstack/react-hotkeys";
import type { ReactNode } from "react";

import { InboxCountBadge } from "../pages/inbox/index.ts";

export const VIEWS = [
  { to: "/", label: "Dashboard", hotkey: "1" },
  { to: "/budget", label: "Budget", hotkey: "2" },
  { to: "/transactions", label: "Transactions", hotkey: "3" },
  { to: "/inbox", label: "To categorize", hotkey: "4", badge: <InboxCountBadge /> },
] as const satisfies readonly {
  to: string;
  label: string;
  hotkey: HotkeyChord;
  badge?: ReactNode;
}[];
