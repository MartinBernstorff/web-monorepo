import { HotkeysProvider, useFormatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Button,
  DestructiveActionButton,
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
  InlineTextForm,
  Kbd,
  Popover,
  PopoverPopup,
  PopoverTrigger,
  cn,
  showActionToast,
} from "@web-monorepo/ui-lib";
import { EllipsisIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import {
  ScenarioDot,
  ScenarioNameSchema,
  applyScenario,
  applyScenarioProblem,
  createScenario,
  deleteScenario,
  renameScenario,
  scenarioChangeCount,
  scenarioNameProblem,
  useBudgetCollections,
  useCategories,
} from "../../../entities/budget/index.ts";
import type { Scenario } from "../../../entities/budget/index.ts";
import { editScenario, scenarioViewOf, toggleScenario } from "../model/scenario-view.ts";
import type { ScenarioView, resolveScenarioView } from "../model/scenario-view.ts";

const REAL_BUDGET_HOTKEY = "Alt+0";
const SCENARIO_HOTKEYS = [
  "Alt+1",
  "Alt+2",
  "Alt+3",
  "Alt+4",
  "Alt+5",
  "Alt+6",
  "Alt+7",
  "Alt+8",
  "Alt+9",
] as const satisfies readonly HotkeyChord[];
const EDIT_SCENARIO_HOTKEYS = [
  "Alt+Shift+1",
  "Alt+Shift+2",
  "Alt+Shift+3",
  "Alt+Shift+4",
  "Alt+Shift+5",
  "Alt+Shift+6",
  "Alt+Shift+7",
  "Alt+Shift+8",
  "Alt+Shift+9",
] as const satisfies readonly HotkeyChord[];
const NEW_SCENARIO_HOTKEY = "Shift+N";
const RENAME_HOTKEY = "Shift+R";
const DUPLICATE_HOTKEY = "Shift+D";
const APPLY_HOTKEY = "Shift+A";
const DELETE_HOTKEY = "Mod+Backspace";

type ResolvedScenarios = ReturnType<typeof resolveScenarioView>;
type NameDialog = { kind: "create" } | { kind: "rename"; scenario: Scenario };

function uniqueName(scenarios: readonly Scenario[], base: string) {
  let name = base;
  for (let index = 2; scenarioNameProblem(scenarios, name) !== undefined; index++) {
    name = `${base} ${index}`;
  }
  return ScenarioNameSchema.parse(name);
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function withHotkey(
  label: string,
  hotkey: HotkeyChord | undefined,
  format: (hotkey: HotkeyChord) => string,
) {
  return hotkey === undefined ? label : `${label} (${format(hotkey)})`;
}

function ScenarioMenu({
  scenario,
  onRename,
  onDuplicate,
  onApply,
}: {
  scenario: Scenario;
  onRename: () => void;
  onDuplicate: () => void;
  onApply: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const formatForDisplay = useFormatForDisplay();
  const items: { label: string; hotkey: HotkeyChord; onSelect: () => void }[] = [
    { label: "Rename", hotkey: RENAME_HOTKEY, onSelect: onRename },
    { label: "Duplicate", hotkey: DUPLICATE_HOTKEY, onSelect: onDuplicate },
    { label: "Apply to real budget", hotkey: APPLY_HOTKEY, onSelect: onApply },
  ];

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={<Button size="icon-xs" variant="ghost" />}
        aria-label={`More actions for ${scenario.name}`}
        title={`More actions for ${scenario.name}`}
      >
        <EllipsisIcon />
      </PopoverTrigger>
      <PopoverPopup align="start" className="w-60">
        <div className="flex flex-col">
          {items.map((item) => (
            <Button
              key={item.label}
              size="sm"
              variant="ghost"
              className="justify-between"
              onClick={() => {
                setIsOpen(false);
                item.onSelect();
              }}
            >
              {item.label}
              <Kbd aria-hidden="true">{formatForDisplay(item.hotkey)}</Kbd>
            </Button>
          ))}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function ScenarioChip({
  scenario,
  index,
  isActive,
  isEditing,
  onToggle,
  onEdit,
  onRename,
  onDuplicate,
  onApply,
  onDelete,
}: {
  scenario: Scenario;
  index: number;
  isActive: boolean;
  isEditing: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onApply: () => void;
  onDelete: () => void;
}) {
  const formatForDisplay = useFormatForDisplay();
  const toggleHotkey = SCENARIO_HOTKEYS[index];
  const editHotkey = EDIT_SCENARIO_HOTKEYS[index];
  const changes = plural(scenarioChangeCount(scenario), "change", "changes");
  const toggleLabel = `${isActive ? "Turn off" : "Turn on"} ${scenario.name} · ${changes}`;
  const toggleProps = {
    size: "xs",
    variant: "ghost",
    "aria-pressed": isActive,
    title: withHotkey(toggleLabel, toggleHotkey, formatForDisplay),
    className: cn(!isActive && "text-muted-foreground"),
    onClick: onToggle,
    children: (
      <>
        <ScenarioDot color={scenario.color} />
        {scenario.name}
      </>
    ),
  } as const;
  const editLabel = `Edit ${scenario.name}`;
  const editProps = {
    size: "icon-xs",
    variant: "ghost",
    "aria-label": editLabel,
    title: withHotkey(editLabel, editHotkey, formatForDisplay),
    className: "text-muted-foreground",
    onClick: onEdit,
    children: <PencilIcon />,
  } as const;

  return (
    <div
      className={cn(
        "flex items-center gap-0.5 rounded-lg border p-0.5",
        isEditing ? "border-foreground/50 bg-card" : "border-transparent",
        isActive && !isEditing && "bg-accent",
      )}
    >
      {toggleHotkey === undefined ? (
        <Button {...toggleProps} />
      ) : (
        <HotkeyButton hotkey={toggleHotkey} showHint={false} {...toggleProps} />
      )}
      {isEditing ? (
        <>
          <ScenarioMenu
            scenario={scenario}
            onRename={onRename}
            onDuplicate={onDuplicate}
            onApply={onApply}
          />
          <DestructiveActionButton
            hotkey={DELETE_HOTKEY}
            showHint={false}
            size="icon-xs"
            variant="destructive-ghost"
            aria-label={`Delete ${scenario.name}`}
            title={withHotkey(`Delete ${scenario.name}`, DELETE_HOTKEY, formatForDisplay)}
            confirmTitle={`Delete ${scenario.name}?`}
            confirmDescription="The scenario, its changes and its new categories are deleted. The real budget is not affected."
            confirmLabel="Delete"
            onConfirm={onDelete}
          >
            <Trash2Icon />
          </DestructiveActionButton>
        </>
      ) : editHotkey === undefined ? (
        <Button {...editProps} />
      ) : (
        <HotkeyButton hotkey={editHotkey} showHint={false} {...editProps} />
      )}
    </div>
  );
}

export function ScenarioBar({
  scenarios,
  resolved,
  onViewChange,
}: {
  scenarios: readonly Scenario[];
  resolved: ResolvedScenarios;
  onViewChange: (view: ScenarioView) => void;
}) {
  const collections = useBudgetCollections();
  const categories = useCategories();
  const formatForDisplay = useFormatForDisplay();
  const [nameDialog, setNameDialog] = useState<NameDialog | undefined>();
  const { active, target } = resolved;
  const activeIds = active.map((scenario) => scenario.id);

  const rename = (scenario: Scenario) => {
    setNameDialog({ kind: "rename", scenario });
  };
  const duplicate = (scenario: Scenario) => {
    const copy = createScenario({
      collections,
      name: uniqueName(scenarios, `${scenario.name} copy`),
      copyOf: scenario,
    });
    onViewChange(
      scenarioViewOf(
        activeIds.map((id) => (id === scenario.id ? copy.id : id)),
        copy.id,
      ),
    );
  };
  const turnOff = (scenario: Scenario) => {
    onViewChange(toggleScenario(resolved, scenario.id));
  };
  const apply = (scenario: Scenario) => {
    const problem = applyScenarioProblem(categories, scenario);
    if (problem !== undefined) {
      showActionToast({ title: `Can't apply ${scenario.name}: ${problem}` });
      return;
    }
    applyScenario({ collections, scenario });
    turnOff(scenario);
  };

  const hasTarget = target !== undefined && nameDialog === undefined;
  useHotkey(RENAME_HOTKEY, () => target && rename(target), { enabled: hasTarget });
  useHotkey(DUPLICATE_HOTKEY, () => target && duplicate(target), { enabled: hasTarget });
  useHotkey(APPLY_HOTKEY, () => target && apply(target), { enabled: hasTarget });

  return (
    <section aria-label="Scenarios" className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs text-muted-foreground">Scenarios</span>
      <div
        className={cn(
          "rounded-lg border p-0.5",
          active.length === 0 ? "border-foreground/50 bg-card" : "border-transparent",
        )}
      >
        <HotkeyButton
          hotkey={REAL_BUDGET_HOTKEY}
          showHint={false}
          size="xs"
          variant="ghost"
          aria-pressed={active.length === 0}
          title={withHotkey("Show the real budget", REAL_BUDGET_HOTKEY, formatForDisplay)}
          className={cn(active.length > 0 && "text-muted-foreground")}
          onClick={() => {
            onViewChange({});
          }}
        >
          Real budget
        </HotkeyButton>
      </div>
      {scenarios.map((scenario, index) => (
        <ScenarioChip
          key={scenario.id}
          scenario={scenario}
          index={index}
          isActive={activeIds.includes(scenario.id)}
          isEditing={target?.id === scenario.id}
          onToggle={() => {
            onViewChange(toggleScenario(resolved, scenario.id));
          }}
          onEdit={() => {
            onViewChange(editScenario(resolved, scenario.id));
          }}
          onRename={() => {
            rename(scenario);
          }}
          onDuplicate={() => {
            duplicate(scenario);
          }}
          onApply={() => {
            apply(scenario);
          }}
          onDelete={() => {
            deleteScenario({ collections, scenario });
            turnOff(scenario);
          }}
        />
      ))}
      <HotkeyButton
        hotkey={NEW_SCENARIO_HOTKEY}
        size="xs"
        variant="ghost"
        className="text-muted-foreground"
        onClick={() => {
          setNameDialog({ kind: "create" });
        }}
      >
        New scenario
      </HotkeyButton>

      <Dialog
        open={nameDialog !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            setNameDialog(undefined);
          }
        }}
      >
        {nameDialog === undefined ? undefined : (
          <DialogPopup>
            <HotkeysProvider
              scope="scenario-name"
              exclusive={{ allow: [ACTION_TOAST_HOTKEY_SCOPE] }}
            >
              <DialogHeader>
                <DialogTitle>
                  {nameDialog.kind === "create"
                    ? "New scenario"
                    : `Rename ${nameDialog.scenario.name}`}
                </DialogTitle>
              </DialogHeader>
              <DialogPanel>
                {nameDialog.kind === "create" ? (
                  <InlineTextForm
                    label="Scenario name"
                    initialValue=""
                    problem={(name) => scenarioNameProblem(scenarios, name)}
                    submitLabel={() => "Create"}
                    onSubmit={(name) => {
                      const scenario = createScenario({
                        collections,
                        name: ScenarioNameSchema.parse(name),
                      });
                      setNameDialog(undefined);
                      onViewChange(scenarioViewOf([...activeIds, scenario.id], scenario.id));
                    }}
                  />
                ) : (
                  <InlineTextForm
                    label="Scenario name"
                    initialValue={nameDialog.scenario.name}
                    problem={(name) => scenarioNameProblem(scenarios, name, nameDialog.scenario.id)}
                    submitLabel={() => "Rename"}
                    onSubmit={(name) => {
                      renameScenario({
                        collections,
                        scenario: nameDialog.scenario,
                        name: ScenarioNameSchema.parse(name),
                      });
                      setNameDialog(undefined);
                    }}
                  />
                )}
              </DialogPanel>
            </HotkeysProvider>
          </DialogPopup>
        )}
      </Dialog>
    </section>
  );
}
