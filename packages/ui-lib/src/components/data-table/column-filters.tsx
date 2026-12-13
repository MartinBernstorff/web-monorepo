import { useHotkey } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import { Button } from "#ui/components/ui/button.tsx";
import { Checkbox } from "#ui/components/ui/checkbox.tsx";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "#ui/components/ui/popover.tsx";
import { cn } from "#ui/lib/utils.ts";
import { ListFilter } from "lucide-react";
import { useRef } from "react";
import type { ReactNode, RefObject } from "react";

export function ColumnFilterButton({
  label,
  hotkey,
  isActive,
  initialFocus,
  popupClassName = "w-72",
  children,
}: {
  label: string;
  hotkey: HotkeyChord;
  isActive: boolean;
  initialFocus?: RefObject<HTMLElement | null> | undefined;
  popupClassName?: string | undefined;
  children: ReactNode;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  useHotkey(hotkey, () => {
    triggerRef.current?.click();
  });
  return (
    <Popover>
      <PopoverTrigger
        ref={triggerRef}
        aria-label={`Filter by ${label.toLowerCase()}${isActive ? " (active)" : ""}`}
        aria-keyshortcuts={hotkey}
        title={`Filter by ${label.toLowerCase()} (${hotkey})`}
        className={cn(
          "inline-flex size-5 cursor-pointer items-center justify-center rounded hover:bg-accent hover:text-foreground",
          isActive ? "bg-primary/10 text-primary" : "opacity-50",
        )}
      >
        <ListFilter aria-hidden="true" className="size-3.5" />
      </PopoverTrigger>
      <PopoverPopup align="start" className={popupClassName} initialFocus={initialFocus ?? true}>
        <div className="flex flex-col gap-3 text-sm font-normal text-foreground">
          <PopoverTitle className="text-sm">Filter by {label.toLowerCase()}</PopoverTitle>
          {children}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export function FilterClearButton({
  disabled,
  onClear,
}: {
  disabled: boolean;
  onClear: () => void;
}) {
  return (
    <Button variant="ghost" size="xs" className="self-end" disabled={disabled} onClick={onClear}>
      Clear
    </Button>
  );
}

export type FilterOption<Value extends string> = {
  value: Value;
  label: string;
  count: number;
  group?: string | undefined;
};

export function OptionsFilter<Value extends string>({
  options,
  selected,
  onChange,
}: {
  options: readonly FilterOption<Value>[];
  selected: readonly Value[];
  onChange: (selected: Value[]) => void;
}) {
  const chosen = new Set(selected);
  return (
    <>
      <ul className="-mx-1 flex max-h-72 flex-col overflow-y-auto">
        {options.map((option, index) => (
          <li key={option.value}>
            {option.group !== undefined && option.group !== options[index - 1]?.group ? (
              <p className="px-1 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                {option.group}
              </p>
            ) : undefined}
            <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-accent">
              <Checkbox
                checked={chosen.has(option.value)}
                onCheckedChange={(checked) => {
                  onChange(
                    checked
                      ? [...selected, option.value]
                      : selected.filter((value) => value !== option.value),
                  );
                }}
              />
              <span className="flex-1 truncate">{option.label}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{option.count}</span>
            </label>
          </li>
        ))}
      </ul>
      <FilterClearButton
        disabled={selected.length === 0}
        onClear={() => {
          onChange([]);
        }}
      />
    </>
  );
}
