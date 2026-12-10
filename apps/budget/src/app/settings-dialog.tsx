import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  DestructiveActionButton,
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
  Input,
} from "@web-monorepo/ui-lib";
import { useState } from "react";
import type { ReactNode } from "react";

import { useSheetSyncStatus } from "../entities/budget/index.ts";
import type { SheetSync } from "../entities/budget/index.ts";
import type { SpreadsheetId } from "../shared/api/index.ts";
import {
  configuredGoogleClientId,
  configuredSpreadsheetId,
  spreadsheetIdFromInput,
  writeDataSource,
} from "../shared/config/index.ts";
import type { DataSource } from "../shared/config/index.ts";
import { LedgerTabsDialog, requestCandidateTabs } from "./ledger-tabs-dialog.tsx";
import { SyncIssuesDialog, issueCount } from "./sync-issues-dialog.tsx";
import { statusText } from "./sync-status.ts";

const CONNECT_HOTKEY = "G";
const USE_SAMPLE_HOTKEY = "Shift+G";
const SWITCH_ACCOUNT_HOTKEY = "W";
const SIGN_OUT_HOTKEY = "Shift+Q";
const OPEN_SHEET_HOTKEY = "O";
const LEDGER_TABS_HOTKEY = "L";
const SYNC_ISSUES_HOTKEY = "I";

function switchDataSource(source: DataSource) {
  writeDataSource(source);
  window.location.reload();
}

const spreadsheetUrl = (spreadsheetId: SpreadsheetId) =>
  `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`;

export function SettingsDialog({
  sync,
  open,
  onClose,
}: {
  sync: SheetSync | undefined;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogPopup className="max-w-lg">
        <HotkeysProvider
          scope="settings"
          exclusive={{ allow: [ACTION_TOAST_HOTKEY_SCOPE] }}
          enabled={open}
        >
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
            <DialogDescription>Where the budget’s data comes from.</DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-6 text-sm">
            {sync === undefined ? <SampleSettings /> : <SheetSettings sync={sync} />}
          </DialogPanel>
        </HotkeysProvider>
      </DialogPopup>
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function SampleSettings() {
  if (configuredGoogleClientId === undefined) {
    return (
      <p className="text-muted-foreground">
        Sample data, stored in this browser. Set <code>VITE_GOOGLE_CLIENT_ID</code> to connect a
        Google Sheet.
      </p>
    );
  }
  return (
    <Section title="Spreadsheet">
      <p className="text-muted-foreground">Sample data, stored in this browser.</p>
      <ConnectSheetForm initialInput={configuredSpreadsheetId ?? ""} label="Connect sheet" />
    </Section>
  );
}

function ConnectSheetForm({ initialInput, label }: { initialInput: string; label: string }) {
  const [input, setInput] = useState(initialInput);
  const spreadsheetId = spreadsheetIdFromInput(input);
  return (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (spreadsheetId !== undefined) {
          switchDataSource({ kind: "sheet", spreadsheetId });
        }
      }}
    >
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
        {label}
      </HotkeyButton>
    </form>
  );
}

function SheetSettings({ sync }: { sync: SheetSync }) {
  const status = useSheetSyncStatus(sync);
  const [candidateTabs, setCandidateTabs] = useState<ReturnType<typeof requestCandidateTabs>>();
  const [showIssues, setShowIssues] = useState(false);
  const issues = status.kind === "synced" ? status.issues : undefined;
  const signedOut = status.kind === "signed-out";
  return (
    <>
      <Section title="Google account">
        <output className="min-h-10 text-muted-foreground">
          {status.kind === "no-access"
            ? `The signed-in Google account can’t open this sheet (Google says: “${status.message}”). Switch to the account the sheet is shared with, or share the sheet with this account.`
            : statusText(status)}
        </output>
        <div className="flex flex-wrap gap-2">
          <HotkeyButton
            size="sm"
            variant={status.kind === "no-access" ? "default" : "outline"}
            hotkey={SWITCH_ACCOUNT_HOTKEY}
            disabled={status.kind === "syncing"}
            onClick={() => {
              void sync.switchAccount();
            }}
          >
            {signedOut ? "Sign in with Google" : "Switch Google account"}
          </HotkeyButton>
          <DestructiveActionButton
            size="sm"
            hotkey={SIGN_OUT_HOTKEY}
            confirmTitle="Sign out of Google?"
            confirmDescription="This also deletes the cached copy of every connected sheet from this browser. Your sheets are not changed."
            confirmLabel="Sign out"
            onConfirm={() => {
              void sync.signOut();
            }}
          >
            Sign out
          </DestructiveActionButton>
        </div>
      </Section>
      <Section title="Spreadsheet">
        <div className="flex flex-wrap gap-2">
          <HotkeyButton
            size="sm"
            variant="outline"
            hotkey={OPEN_SHEET_HOTKEY}
            onClick={() => {
              window.open(spreadsheetUrl(sync.spreadsheetId), "_blank", "noopener");
            }}
          >
            Open in Google Sheets
          </HotkeyButton>
          <HotkeyButton
            size="sm"
            variant="outline"
            hotkey={LEDGER_TABS_HOTKEY}
            disabled={signedOut || status.kind === "no-access"}
            onClick={() => {
              setCandidateTabs(requestCandidateTabs(sync));
            }}
          >
            Ledger tabs
          </HotkeyButton>
          {issues === undefined || issueCount(issues) === 0 ? undefined : (
            <HotkeyButton
              size="sm"
              variant="outline"
              hotkey={SYNC_ISSUES_HOTKEY}
              onClick={() => {
                setShowIssues(true);
              }}
            >
              Show sync issues
            </HotkeyButton>
          )}
        </div>
        <ConnectSheetForm initialInput="" label="Change sheet" />
        <HotkeyButton
          size="sm"
          variant="ghost"
          className="self-start"
          hotkey={USE_SAMPLE_HOTKEY}
          onClick={() => {
            switchDataSource({ kind: "sample" });
          }}
        >
          Use sample data
        </HotkeyButton>
      </Section>
      <LedgerTabsDialog
        sync={sync}
        candidateTabs={candidateTabs}
        onClose={() => {
          setCandidateTabs(undefined);
        }}
      />
      {issues === undefined ? undefined : (
        <SyncIssuesDialog
          issues={issues}
          open={showIssues}
          onClose={() => {
            setShowIssues(false);
          }}
        />
      )}
    </>
  );
}
