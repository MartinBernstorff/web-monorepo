import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
  Input,
  Kbd,
  SelectCombobox,
  useIsMobile,
} from "@web-monorepo/ui-lib";
import { useRef, useState } from "react";

import {
  BUDGETABLE_TYPES,
  BudgetableTypeSchema,
  CATEGORY_TYPE_LABELS,
  CategoryNameSchema,
  DkkSchema,
  addCategory,
  addScenarioCategory,
  categoryNameProblem,
  groupNames,
  resolveGroup,
  useBudgetCollections,
  useCategories,
} from "../../../entities/budget/index.ts";
import type { BudgetableType, CategoryId, Scenario } from "../../../entities/budget/index.ts";

const ADD_HOTKEY = "Mod+Enter";
const GROUPS_LIST_ID = "category-groups";

export function AddCategoryDialog({
  open,
  scenario,
  onClose,
  onAdded,
}: {
  open: boolean;
  scenario: Scenario | undefined;
  onClose: () => void;
  onAdded: (categoryId: CategoryId) => void;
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
      {open ? (
        <AddCategoryForm scenario={scenario} onClose={onClose} onAdded={onAdded} />
      ) : undefined}
    </Dialog>
  );
}

const ZERO = DkkSchema.parse(0);

function AddCategoryForm({
  scenario,
  onClose,
  onAdded,
}: {
  scenario: Scenario | undefined;
  onClose: () => void;
  onAdded: (categoryId: CategoryId) => void;
}) {
  const collections = useBudgetCollections();
  const realCategories = useCategories();
  const categories = [...realCategories, ...(scenario?.categories ?? [])];
  const isMobile = useIsMobile();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const [type, setType] = useState<BudgetableType>("variable");
  const [isSubmitted, setIsSubmitted] = useState(false);

  const nameProblem = categoryNameProblem(categories, name);
  const groups = [...new Set([...groupNames(realCategories), ...categories.map((c) => c.parent)])];
  const resolvedParent = resolveGroup(categories, parent);
  const parentProblem = resolvedParent === undefined ? "Enter a group." : undefined;
  const problem = nameProblem ?? parentProblem;

  return (
    <DialogPopup initialFocus={nameRef} showCloseButton={false}>
      <HotkeysProvider scope="add-category" exclusive={{ allow: [ACTION_TOAST_HOTKEY_SCOPE] }}>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            setIsSubmitted(true);
            if (problem !== undefined || resolvedParent === undefined) {
              return;
            }
            const fields = {
              name: CategoryNameSchema.parse(name.trim()),
              parent: resolvedParent,
              type,
            };
            const category =
              scenario === undefined
                ? addCategory({ collections, ...fields })
                : addScenarioCategory({
                    collections,
                    scenario,
                    category: { ...fields, budgets: { martin: ZERO, vibeke: ZERO } },
                  });
            onAdded(category.id);
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {scenario === undefined ? "Add category" : `Add category to ${scenario.name}`}
            </DialogTitle>
            <DialogDescription>
              {scenario === undefined
                ? "It starts with no budget. Set one in the category's details."
                : "It only exists in this scenario until you apply it to the real budget. Set its budget in the table, or open it to derive the budget from inputs."}
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-3">
            <div className="flex flex-col gap-1 text-sm">
              Name
              <Input
                ref={nameRef}
                aria-label="Name"
                autoComplete="off"
                value={name}
                aria-invalid={isSubmitted && nameProblem !== undefined ? true : undefined}
                onChange={(event) => {
                  setName(event.target.value);
                }}
              />
            </div>
            <div className="flex flex-col gap-1 text-sm">
              Group
              <Input
                aria-label="Group"
                autoComplete="off"
                list={GROUPS_LIST_ID}
                value={parent}
                aria-invalid={isSubmitted && parentProblem !== undefined ? true : undefined}
                onChange={(event) => {
                  setParent(event.target.value);
                }}
              />
              <datalist id={GROUPS_LIST_ID}>
                {groups.map((group) => (
                  <option key={group} value={group} aria-label={group} />
                ))}
              </datalist>
            </div>
            <div className="flex flex-col gap-1 text-sm">
              Type
              <SelectCombobox
                aria-label="Type"
                options={BUDGETABLE_TYPES.map((option) => ({
                  value: option,
                  label: CATEGORY_TYPE_LABELS[option],
                }))}
                value={type}
                onValueChange={(next) => {
                  setType(BudgetableTypeSchema.parse(next));
                }}
              />
            </div>
            <p role="alert" className="min-h-5 text-sm text-destructive-foreground">
              {isSubmitted ? problem : undefined}
            </p>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" aria-keyshortcuts="Escape" onClick={onClose}>
              Cancel
              {isMobile ? undefined : <Kbd aria-hidden="true">Esc</Kbd>}
            </Button>
            <HotkeyButton type="submit" hotkey={ADD_HOTKEY}>
              Add category
            </HotkeyButton>
          </DialogFooter>
        </form>
      </HotkeysProvider>
    </DialogPopup>
  );
}
