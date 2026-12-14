import { useHotkey } from "@tanstack/react-hotkeys";
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import {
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
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { ScopeSwitch, nextScope } from "../entities/budget/index.ts";
import { ScenarioViewSchema } from "../widgets/scenario-bar/index.ts";
import { OpenInputContext } from "../features/formula-editor/index.ts";
import type { Scope, SheetSync } from "../entities/budget/index.ts";
import { DataSourcePanel } from "./data-source-panel.tsx";
import { ScopeContext } from "./scope.ts";
import { VIEWS } from "./views.tsx";

const NEXT_SCOPE_HOTKEY = "P";
const TOGGLE_SIDEBAR_HOTKEY = "Mod+B";

export function AppShell({ sync, children }: { sync: SheetSync | undefined; children: ReactNode }) {
  const [scope, setScope] = useState<Scope>("all");
  const isMobile = useIsMobile();
  const router = useRouter();
  const navigate = useNavigate();

  useEffect(() => {
    for (const view of VIEWS) {
      void router.preloadRoute({ to: view.to });
    }
  }, [router]);

  useHotkey(NEXT_SCOPE_HOTKEY, () => {
    setScope(nextScope(scope));
  });

  return (
    <OpenInputContext
      value={(inputId) => {
        const scenarioView = ScenarioViewSchema.safeParse(router.state.location.search).data;
        void navigate({ to: "/inputs", search: { ...scenarioView, input: inputId } });
      }}
    >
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
                <ViewMenu />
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
        <SidebarInset className="h-svh overflow-y-auto bg-muted/40">
          <MobileHeader />
          <div className="flex min-h-0 w-full max-w-6xl flex-1 flex-col p-5">
            {sync === undefined ? (
              <p className="mb-4 rounded-lg border border-warning/30 bg-warning/8 px-2.5 py-1.5 text-xs text-warning-foreground">
                Sample data: categories and budgets are shaped on the “Monthly” tab. Accounts,
                balances and transactions are invented. Nothing is written to the sheet.
              </p>
            ) : undefined}
            <ScopeContext value={scope}>{children}</ScopeContext>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </OpenInputContext>
  );
}

function ViewMenu() {
  const { setOpenMobile } = useSidebar();
  const pathname = useLocation({ select: (location) => location.pathname });
  const navigate = useNavigate();
  return (
    <SidebarMenu>
      {VIEWS.map((view) => {
        const isActive = pathname === view.to;
        return (
          <SidebarMenuItem key={view.to}>
            <SidebarMenuHotkeyButton
              hotkey={view.hotkey}
              isActive={isActive}
              aria-current={isActive ? "page" : undefined}
              className="justify-between"
              onClick={() => {
                void navigate({ to: view.to });
                setOpenMobile(false);
              }}
            >
              <span className="flex min-w-0 items-center gap-2">
                {view.label}
                {"badge" in view ? view.badge : undefined}
              </span>
            </SidebarMenuHotkeyButton>
          </SidebarMenuItem>
        );
      })}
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
