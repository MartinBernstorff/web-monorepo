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
  SelectCombobox,
} from "@web-monorepo/ui-lib";
import { Suspense, use, useState } from "react";
import { z } from "zod";

import { OWNER_LABELS, OwnerSchema } from "../entities/budget/index.ts";
import type { LedgerTab, Owner, SheetSync } from "../entities/budget/index.ts";
import type { SheetTitle } from "../shared/api/index.ts";

const SAVE_HOTKEY = "Mod+Enter";
const NOT_A_LEDGER = "none";
const LedgerChoiceSchema = z.union([OwnerSchema, z.literal(NOT_A_LEDGER)]);
type LedgerChoice = z.infer<typeof LedgerChoiceSchema>;

const DEFAULT_OWNER_BY_TITLE: ReadonlyMap<string, Owner> = new Map([
  ["ledger", "martin"],
  ["vledger", "vibeke"],
  ["sledger", "joint"],
]);

function initialChoices(
  savedTabs: readonly LedgerTab[],
  titles: readonly SheetTitle[],
): ReadonlyMap<SheetTitle, LedgerChoice> {
  if (savedTabs.length > 0) {
    return new Map(savedTabs.map((tab) => [tab.title, tab.owner]));
  }
  return new Map(
    titles.flatMap((title) => {
      const owner = DEFAULT_OWNER_BY_TITLE.get(title.trim().toLowerCase());
      return owner === undefined ? [] : [[title, owner] as const];
    }),
  );
}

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
                Pick the tabs that hold your transactions, and whose ledger each one is. A joint
                ledger doesn’t need a Beløb for mig column.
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
  const [choices, setChoices] = useState(() =>
    initialChoices(sync.getLedgerTabs(), candidates.kind === "loaded" ? candidates.titles : []),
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
              <SelectCombobox
                size="sm"
                className="w-40"
                aria-label={`Whose ledger is ${title}`}
                options={[
                  { value: NOT_A_LEDGER, label: "Not a ledger" },
                  ...OwnerSchema.options.map((owner) => ({
                    value: owner,
                    label: owner === "joint" ? "Joint ledger" : `${OWNER_LABELS[owner]}’s ledger`,
                  })),
                ]}
                value={choices.get(title) ?? NOT_A_LEDGER}
                onValueChange={(choice) => {
                  setChoices(new Map(choices).set(title, choice));
                }}
              />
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
