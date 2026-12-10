import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Button,
  DestructiveActionButton,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Kbd,
  SelectCombobox,
  useIsMobile,
} from "@web-monorepo/ui-lib";
import { useState } from "react";

import {
  categoryUsage,
  deleteGroup,
  groupNames,
  renameGroup,
  resolveGroup,
  useAccounts,
  useBudgetCollections,
  useCategories,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type { ParentGroup } from "../../../entities/budget/index.ts";
import { InlineTextForm } from "../../../shared/ui/inline-text-form.tsx";

const DELETE_HOTKEY = "Mod+Backspace";

export function EditGroupsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogPopup showCloseButton={false}>
        {open ? (
          <HotkeysProvider scope="edit-groups" exclusive={{ allow: [ACTION_TOAST_HOTKEY_SCOPE] }}>
            <EditGroups onClose={onClose} />
          </HotkeysProvider>
        ) : undefined}
      </DialogPopup>
    </Dialog>
  );
}

function EditGroups({ onClose }: { onClose: () => void }) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const transactions = useTransactions();
  const accounts = useAccounts();
  const isMobile = useIsMobile();
  const groups = groupNames(categories);
  const [selected, setSelected] = useState<ParentGroup>();
  const group = selected !== undefined && groups.includes(selected) ? selected : groups[0];
  const members = categories.filter((category) => category.parent === group);
  const archivedCount = members.filter((category) => category.archived).length;
  const usage = categoryUsage(
    new Set(members.map((category) => category.id)),
    transactions,
    accounts,
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>Edit groups</DialogTitle>
        <DialogDescription>
          Add a group by adding a category to it, or by moving a category there.
        </DialogDescription>
      </DialogHeader>
      {group === undefined ? (
        <DialogPanel>
          <p className="text-sm text-muted-foreground">There are no groups yet.</p>
        </DialogPanel>
      ) : (
        <DialogPanel className="flex flex-col gap-3 text-sm">
          <div className="flex flex-col gap-1">
            Group
            <SelectCombobox
              aria-label="Group"
              options={groups.map((name) => ({ value: name, label: name }))}
              value={group}
              onValueChange={setSelected}
            />
            <span className="text-xs text-muted-foreground">
              {members.length === 1 ? "1 category" : `${members.length} categories`}
              {archivedCount === 0 ? "" : `, ${archivedCount} archived`}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            Rename to
            <InlineTextForm
              key={group}
              label="New group name"
              initialValue={group}
              suggestions={groups.filter((name) => name !== group)}
              problem={(value) =>
                resolveGroup(categories, value) === undefined ? "Enter a group." : undefined
              }
              submitLabel={(value) => {
                const target = resolveGroup(categories, value);
                return target !== undefined && target !== group && groups.includes(target)
                  ? `Merge into ${target}`
                  : "Rename group";
              }}
              onSubmit={(value) => {
                const target = resolveGroup(categories, value);
                if (target !== undefined) {
                  renameGroup({ collections, from: group, to: target });
                  setSelected(target);
                }
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DestructiveActionButton
              hotkey={DELETE_HOTKEY}
              size="sm"
              disabled={usage > 0}
              confirmTitle={`Delete ${group}?`}
              confirmDescription={`Its ${members.length === 1 ? "category" : `${members.length} categories`} and their budgets are deleted. No transactions use them.`}
              confirmLabel="Delete"
              onConfirm={() => {
                deleteGroup({ collections, group });
              }}
            >
              Delete group
            </DestructiveActionButton>
            {usage > 0 ? (
              <span className="text-xs text-muted-foreground">
                Its categories are in use. Move them to another group, or merge this group into one.
              </span>
            ) : undefined}
          </div>
        </DialogPanel>
      )}
      <DialogFooter>
        <Button variant="outline" aria-keyshortcuts="Escape" onClick={onClose}>
          Close
          {isMobile ? undefined : <Kbd aria-hidden="true">Esc</Kbd>}
        </Button>
      </DialogFooter>
    </>
  );
}
