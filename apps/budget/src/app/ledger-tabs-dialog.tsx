import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
  NativeSelect,
} from "@web-monorepo/ui-lib";
import { Suspense, use, useState } from "react";
import { z } from "zod";

import { OWNER_LABELS, TransferringOwnerSchema } from "../entities/budget/index.ts";
import type { LedgerTab, SheetSync } from "../entities/budget/index.ts";
import type { SheetTitle } from "../shared/api/index.ts";

const SAVE_HOTKEY = "Mod+Enter";
const NOT_A_LEDGER = "none";
const LedgerChoiceSchema = z.union([TransferringOwnerSchema, z.literal(NOT_A_LEDGER)]);
type LedgerChoice = z.infer<typeof LedgerChoiceSchema>;

type CandidateTabs =
  | { kind: "loaded"; titles: readonly SheetTitle[] }
  | { kind: "error"; message: string };

export function requestCandidateTabs(sync: SheetSync): Promise<CandidateTabs> {
  return sync.listCandidateTabs().then(
    (titles) => ({ kind: "loaded", titles }),
    (error: unknown) => ({
      kind: "error",
      message: error instanceof Error ? error.message : String(error),
    }),
  );
}

export function LedgerTabsDialog({
  sync,
  candidateTabs,
  onClose,
}: {
  sync: SheetSync;
  candidateTabs: Promise<CandidateTabs> | undefined;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={candidateTabs !== undefined}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogPopup>
        {candidateTabs === undefined ? undefined : (
          <HotkeysProvider scope="ledger-tabs" exclusive={{ allow: [ACTION_TOAST_HOTKEY_SCOPE] }}>
            <DialogHeader>
              <DialogTitle>Ledger tabs</DialogTitle>
              <DialogDescription>
                Pick the tabs that hold your transactions, and whose ledger each one is.
              </DialogDescription>
            </DialogHeader>
            <Suspense
              fallback={
                <DialogPanel>
                  <p className="min-h-24 text-sm text-muted-foreground">
                    Reading the sheet’s tabs…
                  </p>
                </DialogPanel>
              }
            >
              <LedgerTabsForm sync={sync} candidateTabs={candidateTabs} onClose={onClose} />
            </Suspense>
          </HotkeysProvider>
        )}
      </DialogPopup>
    </Dialog>
  );
}

function LedgerTabsForm({
  sync,
  candidateTabs,
  onClose,
}: {
  sync: SheetSync;
  candidateTabs: Promise<CandidateTabs>;
  onClose: () => void;
}) {
  const candidates = use(candidateTabs);
  const [choices, setChoices] = useState<ReadonlyMap<SheetTitle, LedgerChoice>>(
    () => new Map(sync.getLedgerTabs().map((tab) => [tab.title, tab.owner])),
  );

  if (candidates.kind === "error") {
    return (
      <DialogPanel>
        <p className="min-h-24 text-sm text-destructive-foreground">
          Couldn’t read the sheet’s tabs: {candidates.message}
        </p>
      </DialogPanel>
    );
  }

  const ledgerTabs: LedgerTab[] = candidates.titles.flatMap((title) => {
    const owner = choices.get(title) ?? NOT_A_LEDGER;
    return owner === NOT_A_LEDGER ? [] : [{ title, owner }];
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void sync.setLedgerTabs(ledgerTabs);
        onClose();
      }}
    >
      <DialogPanel>
        <ul className="flex min-h-24 flex-col gap-2 text-sm">
          {candidates.titles.map((title) => (
            <li key={title} className="flex items-center justify-between gap-4">
              <span>{title}</span>
              <NativeSelect
                size="sm"
                className="w-36"
                aria-label={`Whose ledger is ${title}`}
                value={choices.get(title) ?? NOT_A_LEDGER}
                onChange={(event) => {
                  const choice = LedgerChoiceSchema.parse(event.target.value);
                  setChoices(new Map(choices).set(title, choice));
                }}
              >
                <option value={NOT_A_LEDGER}>Not a ledger</option>
                {TransferringOwnerSchema.options.map((owner) => (
                  <option key={owner} value={owner}>
                    {OWNER_LABELS[owner]}’s ledger
                  </option>
                ))}
              </NativeSelect>
            </li>
          ))}
        </ul>
      </DialogPanel>
      <DialogFooter>
        <HotkeyButton type="submit" size="sm" hotkey={SAVE_HOTKEY}>
          Save and sync
        </HotkeyButton>
      </DialogFooter>
    </form>
  );
}
