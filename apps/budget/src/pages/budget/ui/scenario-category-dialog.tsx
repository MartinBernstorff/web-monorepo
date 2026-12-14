import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Dialog,
  DialogDescription,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
} from "@web-monorepo/ui-lib";

import {
  isDerived,
  makeScenarioCategoryDerived,
  makeScenarioCategoryPlain,
  useBudgetCollections,
} from "../../../entities/budget/index.ts";
import type {
  ActiveScenarios,
  Category,
  CombinedCategory,
  Scenario,
} from "../../../entities/budget/index.ts";
import { DerivedBudgetSection } from "../../../widgets/category-detail/index.ts";

const DERIVE_HOTKEY = "D";

export function ScenarioCategoryDialog({
  row,
  open,
  scenarios,
  onClose,
}: {
  row: CombinedCategory | undefined;
  open: boolean;
  scenarios: ActiveScenarios;
  onClose: () => void;
}) {
  const owner = scenarios.active.find((scenario) => scenario.id === row?.addedBy);
  return (
    <Dialog
      open={open && row !== undefined && owner !== undefined}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogPopup className="max-w-4xl">
        {row === undefined || owner === undefined ? undefined : (
          <HotkeysProvider
            scope="scenario-category"
            exclusive={{ allow: [ACTION_TOAST_HOTKEY_SCOPE] }}
            enabled={open}
          >
            <ScenarioCategoryDetail category={row.category} owner={owner} scenarios={scenarios} />
          </HotkeysProvider>
        )}
      </DialogPopup>
    </Dialog>
  );
}

function ScenarioCategoryDetail({
  category,
  owner,
  scenarios,
}: {
  category: Category;
  owner: Scenario;
  scenarios: ActiveScenarios;
}) {
  const collections = useBudgetCollections();
  const derived = isDerived(category);
  return (
    <>
      <header className="border-b px-6 pt-5 pb-4">
        <DialogDescription>
          {category.parent} · New in {owner.name}
          {derived ? " · Derived budget" : ""}
        </DialogDescription>
        <DialogTitle className="mt-1 text-2xl">{category.name}</DialogTitle>
        <div className="mt-2">
          <HotkeyButton
            hotkey={DERIVE_HOTKEY}
            size="xs"
            variant="outline"
            onClick={() => {
              if (derived) {
                makeScenarioCategoryPlain({
                  collections,
                  scenario: owner,
                  categoryId: category.id,
                  activeScenarios: scenarios.active,
                });
              } else {
                makeScenarioCategoryDerived({
                  collections,
                  scenario: owner,
                  categoryId: category.id,
                });
              }
            }}
          >
            {derived ? "Make plain" : "Make derived"}
          </HotkeyButton>
        </div>
      </header>
      <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-6 pt-4 pb-6">
        {derived ? (
          <DerivedBudgetSection category={category} scenarios={scenarios} owner={owner} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Its budget is set in the budget table. Make it derived to compute it from inputs
            instead.
          </p>
        )}
      </div>
    </>
  );
}
