import { useHotkey } from "@tanstack/react-hotkeys";
import { ActionToastProvider, HotkeyButton, Kbd, useIsMobile } from "@web-monorepo/ui-lib";
import { useState } from "react";

import {
  BudgetCollectionsProvider,
  SAMPLE_TODAY,
  ScopeSwitch,
  TodayProvider,
  nextScope,
  toIsoDate,
} from "../entities/budget/index.ts";
import type { BudgetCollections, Scope, SheetSync } from "../entities/budget/index.ts";
import { DataSourcePanel } from "./data-source-panel.tsx";
import { VIEW_IDS, VIEWS } from "./views.tsx";
import type { AppLocation, ViewId } from "./views.tsx";

const NEXT_SCOPE_HOTKEY = "P";

export function App({
  collections,
  sync,
  initialView = "dashboard",
}: {
  collections: BudgetCollections;
  sync?: SheetSync | undefined;
  initialView?: ViewId;
}) {
  const [today] = useState(() => toIsoDate(sync === undefined ? SAMPLE_TODAY : new Date()));
  return (
    <BudgetCollectionsProvider value={collections}>
      <TodayProvider value={today}>
        <ActionToastProvider>
          <AppShell initialView={initialView} sync={sync} />
        </ActionToastProvider>
      </TodayProvider>
    </BudgetCollectionsProvider>
  );
}

function AppShell({ initialView, sync }: { initialView: ViewId; sync: SheetSync | undefined }) {
  const [location, setLocation] = useState<AppLocation>({ view: initialView });
  const { view } = location;
  const [scope, setScope] = useState<Scope>("martin");
  const isMobile = useIsMobile();

  useHotkey(NEXT_SCOPE_HOTKEY, () => {
    setScope(nextScope(scope));
  });

  return (
    <div className="grid min-h-svh bg-muted/40 text-foreground md:grid-cols-[13rem_minmax(0,1fr)]">
      <nav
        aria-label="Views"
        className="flex flex-wrap items-center gap-1 border-b bg-background p-3 md:flex-col md:items-stretch md:border-r md:border-b-0"
      >
        <div className="flex items-center gap-2 px-2 pb-3 font-semibold">
          <span className="size-2.5 rounded-sm bg-primary" />
          Budget
        </div>
        {VIEW_IDS.map((id) => (
          <HotkeyButton
            key={id}
            hotkey={VIEWS[id].hotkey}
            variant={view === id ? "secondary" : "ghost"}
            aria-current={view === id ? "page" : undefined}
            className="justify-between"
            onClick={() => {
              setLocation({ view: id });
            }}
          >
            <span className="flex items-center gap-2">
              {VIEWS[id].label}
              {VIEWS[id].badge}
            </span>
          </HotkeyButton>
        ))}
        <div className="mt-2 flex items-center gap-2 px-1 md:mt-4">
          <ScopeSwitch scope={scope} onScopeChange={setScope} />
          {isMobile ? undefined : <Kbd aria-hidden="true">{NEXT_SCOPE_HOTKEY}</Kbd>}
        </div>
        <DataSourcePanel sync={sync} />
      </nav>
      <main className="w-full max-w-6xl p-5 pb-20">
        {sync === undefined ? (
          <p className="mb-4 rounded-lg border border-warning/30 bg-warning/8 px-2.5 py-1.5 text-xs text-warning-foreground">
            Sample data: categories and budgets are shaped on the “Monthly” tab. Accounts, balances
            and transactions are invented. Nothing is written to the sheet.
          </p>
        ) : undefined}
        {VIEWS[view].render({ scope, location, navigate: setLocation })}
      </main>
    </div>
  );
}
