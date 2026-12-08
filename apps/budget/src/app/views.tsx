import type { HotkeyChord } from "@tanstack/react-hotkeys";
import type { ReactNode } from "react";

import { InboxCountBadge } from "../pages/inbox/index.ts";

export const VIEWS = [
  { to: "/budget", label: "Budget", hotkey: "1" },
  { to: "/transactions", label: "Transactions", hotkey: "2" },
  { to: "/inbox", label: "To categorize", hotkey: "3", badge: <InboxCountBadge /> },
] as const satisfies readonly {
  to: string;
  label: string;
  hotkey: HotkeyChord;
  badge?: ReactNode;
}[];
