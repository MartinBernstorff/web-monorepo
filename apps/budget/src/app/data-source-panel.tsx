import { HotkeyButton } from "@web-monorepo/ui-lib";
import { useEffect, useState } from "react";

import { useSheetSyncStatus } from "../entities/budget/index.ts";
import type { SheetSync, SheetSyncStatus } from "../entities/budget/index.ts";
import { LedgerTabsDialog, requestCandidateTabs } from "./ledger-tabs-dialog.tsx";
import { SettingsDialog } from "./settings-dialog.tsx";
import { statusText } from "./sync-status.ts";

const SYNC_HOTKEY = "R";
const SETTINGS_HOTKEY = ",";

export function DataSourcePanel({ sync }: { sync: SheetSync | undefined }) {
  return (
    <section
      aria-label="Data source"
      className="flex flex-col gap-2 border-t px-2 pt-3 text-xs text-muted-foreground"
    >
      {sync === undefined ? <SampleDataSource /> : <SheetDataSource sync={sync} />}
    </section>
  );
}

function SampleDataSource() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p>Sample data, stored in this browser.</p>
      <SettingsButton
        onClick={() => {
          setOpen(true);
        }}
      />
      <SettingsDialog
        sync={undefined}
        open={open}
        onClose={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

function SheetDataSource({ sync }: { sync: SheetSync }) {
  const status = useSheetSyncStatus(sync);
  const [open, setOpen] = useState(() => opensSettings(status));
  const [candidateTabs, setCandidateTabs] = useState<ReturnType<typeof requestCandidateTabs>>();
  const [seenStatus, setSeenStatus] = useState(status);
  const hasLedgerTabs = sync.getLedgerTabs().length > 0;
  if (status !== seenStatus) {
    setSeenStatus(status);
    if (opensSettings(status)) {
      setOpen(true);
    }
  }
  useEffect(
    () =>
      sync.subscribe(() => {
        if (sync.getStatus().kind === "synced" && sync.getLedgerTabs().length === 0) {
          setCandidateTabs(requestCandidateTabs(sync));
        }
      }),
    [sync],
  );
  return (
    <>
      <output className="min-h-8">
        {statusText(status)}
        {hasLedgerTabs ? undefined : " Pick your ledger tabs in Settings to see transactions."}
      </output>
      {status.kind === "signed-out" ? (
        <HotkeyButton
          size="sm"
          hotkey={SYNC_HOTKEY}
          onClick={() => {
            void sync.signIn();
          }}
        >
          Sign in with Google
        </HotkeyButton>
      ) : (
        <HotkeyButton
          size="sm"
          variant="outline"
          hotkey={SYNC_HOTKEY}
          disabled={status.kind === "syncing"}
          onClick={() => {
            void sync.syncNow();
          }}
        >
          Sync now
        </HotkeyButton>
      )}
      <SettingsButton
        onClick={() => {
          setOpen(true);
        }}
      />
      <SettingsDialog
        sync={sync}
        open={open}
        onClose={() => {
          setOpen(false);
        }}
      />
      <LedgerTabsDialog
        sync={sync}
        candidateTabs={candidateTabs}
        onClose={() => {
          setCandidateTabs(undefined);
        }}
      />
    </>
  );
}

const opensSettings = (status: SheetSyncStatus) => status.kind === "no-access";

function SettingsButton({ onClick }: { onClick: () => void }) {
  return (
    <HotkeyButton size="sm" variant="ghost" hotkey={SETTINGS_HOTKEY} onClick={onClick}>
      Settings
    </HotkeyButton>
  );
}
