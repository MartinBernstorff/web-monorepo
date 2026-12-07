import { HotkeyButton, Input } from "@web-monorepo/ui-lib";
import { useState } from "react";

import { useSheetSyncStatus } from "../entities/budget/index.ts";
import type { SheetSync, SheetSyncStatus } from "../entities/budget/index.ts";
import {
  configuredGoogleClientId,
  configuredSpreadsheetId,
  spreadsheetIdFromInput,
  writeDataSource,
} from "../shared/config/index.ts";
import type { DataSource } from "../shared/config/index.ts";
import { LedgerTabsDialog, requestCandidateTabs } from "./ledger-tabs-dialog.tsx";

const CONNECT_HOTKEY = "G";
const SYNC_HOTKEY = "R";
const USE_SAMPLE_HOTKEY = "Shift+G";
const LEDGER_TABS_HOTKEY = "L";

function switchDataSource(source: DataSource) {
  writeDataSource(source);
  window.location.reload();
}

export function DataSourcePanel({ sync }: { sync: SheetSync | undefined }) {
  return (
    <section
      aria-label="Data source"
      className="mt-auto hidden flex-col gap-2 border-t px-2 pt-3 text-xs text-muted-foreground md:flex"
    >
      {sync === undefined ? <SampleDataSource /> : <SheetDataSource sync={sync} />}
    </section>
  );
}

function SampleDataSource() {
  const [input, setInput] = useState<string>(configuredSpreadsheetId ?? "");
  const spreadsheetId = spreadsheetIdFromInput(input);

  if (configuredGoogleClientId === undefined) {
    return (
      <p>
        Sample data, stored in this browser. Set <code>VITE_GOOGLE_CLIENT_ID</code> to connect a
        Google Sheet.
      </p>
    );
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (spreadsheetId !== undefined) {
          switchDataSource({ kind: "sheet", spreadsheetId });
        }
      }}
    >
      <p>Sample data, stored in this browser.</p>
      <Input
        size="sm"
        aria-label="Spreadsheet URL or ID"
        placeholder="Spreadsheet URL or ID"
        value={input}
        onChange={(event) => {
          setInput(event.target.value);
        }}
      />
      <HotkeyButton
        type="submit"
        size="sm"
        variant="outline"
        hotkey={CONNECT_HOTKEY}
        disabled={spreadsheetId === undefined}
      >
        Connect sheet
      </HotkeyButton>
    </form>
  );
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function statusText(status: SheetSyncStatus) {
  switch (status.kind) {
    case "idle": {
      return "Showing the cached copy.";
    }
    case "signed-out": {
      return "Signed out — sign in with Google to sync and save edits. Showing the cached copy.";
    }
    case "syncing": {
      return "Syncing with the sheet…";
    }
    case "synced": {
      const problems = [
        status.skippedRows === 0
          ? undefined
          : `${plural(status.skippedRows, "sheet row", "sheet rows")} couldn’t be read and were skipped.`,
        status.unknownCategoryRows === 0
          ? undefined
          : `${plural(status.unknownCategoryRows, "ledger row has", "ledger rows have")} a category the app doesn’t know, shown as uncategorized.`,
      ].filter((problem) => problem !== undefined);
      return problems.length === 0 ? "Synced with the sheet." : `Synced. ${problems.join(" ")}`;
    }
    case "error": {
      return `Sync failed: ${status.message}`;
    }
  }
}

function SheetDataSource({ sync }: { sync: SheetSync }) {
  const status = useSheetSyncStatus(sync);
  const [candidateTabs, setCandidateTabs] = useState<ReturnType<typeof requestCandidateTabs>>();
  const hasLedgerTabs = sync.getLedgerTabs().length > 0;
  return (
    <>
      <output className="min-h-8">
        {statusText(status)}
        {hasLedgerTabs ? undefined : " Pick your ledger tabs to see transactions."}
      </output>
      {status.kind === "signed-out" ? (
        <HotkeyButton
          size="sm"
          variant="outline"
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
      <HotkeyButton
        size="sm"
        variant={hasLedgerTabs ? "ghost" : "outline"}
        hotkey={LEDGER_TABS_HOTKEY}
        disabled={status.kind === "signed-out"}
        onClick={() => {
          setCandidateTabs(requestCandidateTabs(sync));
        }}
      >
        Ledger tabs
      </HotkeyButton>
      <LedgerTabsDialog
        sync={sync}
        candidateTabs={candidateTabs}
        onClose={() => {
          setCandidateTabs(undefined);
        }}
      />
      <HotkeyButton
        size="sm"
        variant="ghost"
        hotkey={USE_SAMPLE_HOTKEY}
        onClick={() => {
          switchDataSource({ kind: "sample" });
        }}
      >
        Use sample data
      </HotkeyButton>
    </>
  );
}
