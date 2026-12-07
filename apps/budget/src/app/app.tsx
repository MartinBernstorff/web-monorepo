import { useHotkey } from "@tanstack/react-hotkeys";
import {
  ActionToastProvider,
  HotkeyButton,
  Kbd,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuHotkeyButton,
  SidebarMenuItem,
  SidebarProvider,
  useIsMobile,
  useSidebar,
} from "@web-monorepo/ui-lib";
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
const TOGGLE_SIDEBAR_HOTKEY = "Mod+B";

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
    <SidebarProvider className="text-foreground">
      <Sidebar>
        <SidebarHeader>
          <div className="flex items-center gap-2 px-2 pt-1 font-semibold">
            <span className="size-2.5 rounded-sm bg-primary" />
            Budget
          </div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <nav aria-label="Views">
              <ViewMenu
                view={view}
                onNavigate={(id) => {
                  setLocation({ view: id });
                }}
              />
            </nav>
          </SidebarGroup>
          <SidebarGroup>
            <div className="flex items-center gap-2 px-1">
              <ScopeSwitch scope={scope} onScopeChange={setScope} />
              {isMobile ? undefined : <Kbd aria-hidden="true">{NEXT_SCOPE_HOTKEY}</Kbd>}
            </div>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <DataSourcePanel sync={sync} />
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="bg-muted/40">
        <MobileHeader />
        <div className="w-full max-w-6xl p-5 pb-20">
          {sync === undefined ? (
            <p className="mb-4 rounded-lg border border-warning/30 bg-warning/8 px-2.5 py-1.5 text-xs text-warning-foreground">
              Sample data: categories and budgets are shaped on the “Monthly” tab. Accounts,
              balances and transactions are invented. Nothing is written to the sheet.
            </p>
          ) : undefined}
          {VIEWS[view].render({ scope, location, navigate: setLocation })}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

function ViewMenu({ view, onNavigate }: { view: ViewId; onNavigate: (id: ViewId) => void }) {
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenu>
      {VIEW_IDS.map((id) => (
        <SidebarMenuItem key={id}>
          <SidebarMenuHotkeyButton
            hotkey={VIEWS[id].hotkey}
            isActive={view === id}
            aria-current={view === id ? "page" : undefined}
            className="justify-between"
            onClick={() => {
              onNavigate(id);
              setOpenMobile(false);
            }}
          >
            <span className="flex min-w-0 items-center gap-2">
              {VIEWS[id].label}
              {VIEWS[id].badge}
            </span>
          </SidebarMenuHotkeyButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

function MobileHeader() {
  const { isMobile, toggleSidebar } = useSidebar();
  if (!isMobile) {
    return;
  }
  return (
    <header className="sticky top-0 z-10 flex items-center gap-2 border-b bg-background px-3 py-2">
      <HotkeyButton
        hotkey={TOGGLE_SIDEBAR_HOTKEY}
        variant="ghost"
        size="sm"
        onClick={toggleSidebar}
      >
        Menu
      </HotkeyButton>
      <span className="font-semibold">Budget</span>
    </header>
  );
}
