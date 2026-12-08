import { useHotkey } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import {
  Button,
  Checkbox,
  DateField,
  Input,
  Popover,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
  SegmentedControl,
  cn,
  formatDkkInput,
  parseDkkInput,
} from "@web-monorepo/ui-lib";
import { ListFilter } from "lucide-react";
import { useRef } from "react";
import type { ReactNode, Ref, RefObject } from "react";

import { DkkSchema, IsoDateSchema } from "../../../entities/budget/index.ts";
import type { IsoDate } from "../../../entities/budget/index.ts";
import type { AmountFilter, DateRange, Direction } from "../model/view.ts";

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

function ClearButton({ disabled, onClear }: { disabled: boolean; onClear: () => void }) {
  return (
    <Button variant="ghost" size="xs" className="self-end" disabled={disabled} onClick={onClear}>
      Clear
    </Button>
  );
}

export function DateRangeFilter({
  value,
  bounds,
  today,
  fromRef,
  onChange,
}: {
  value: DateRange;
  bounds: DateRange;
  today: IsoDate;
  fromRef: Ref<HTMLInputElement>;
  onChange: (value: DateRange) => void;
}) {
  const field = (key: keyof DateRange, label: string, ref: Ref<HTMLInputElement> = null) => (
    <DateField
      ref={ref}
      label={label}
      size="sm"
      today={today}
      value={value[key] ?? bounds[key]}
      onValueChange={(next) => {
        const parsed = IsoDateSchema.safeParse(next);
        onChange({ ...value, [key]: parsed.success ? parsed.data : undefined });
      }}
    />
  );
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {field("from", "From", fromRef)}
        {field("to", "To")}
      </div>
      <ClearButton
        disabled={value.from === undefined && value.to === undefined}
        onClear={() => {
          onChange({});
        }}
      />
    </>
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
      <ClearButton
        disabled={selected.length === 0}
        onClear={() => {
          onChange([]);
        }}
      />
    </>
  );
}

const DIRECTION_OPTIONS = [
  { value: "all", label: "All" },
  { value: "out", label: "Money out" },
  { value: "in", label: "Money in" },
] as const satisfies readonly { value: Direction | "all"; label: string }[];

function MoneyBound({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
}) {
  const commit = (text: string) => {
    const parsed = parseDkkInput(text);
    onChange(text.trim() === "" || parsed === null ? undefined : Math.abs(parsed));
  };
  return (
    <label className="flex flex-1 flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <Input
        key={value ?? ""}
        nativeInput
        size="sm"
        inputMode="numeric"
        autoComplete="off"
        placeholder="kr"
        defaultValue={value === undefined ? "" : formatDkkInput(value)}
        onBlur={(event) => {
          commit(event.currentTarget.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            commit(event.currentTarget.value);
          }
        }}
      />
    </label>
  );
}

export function AmountRangeFilter({
  value,
  onChange,
}: {
  value: AmountFilter;
  onChange: (value: AmountFilter) => void;
}) {
  const bound = (key: "min" | "max") => (amount: number | undefined) => {
    onChange({ ...value, [key]: amount === undefined ? undefined : DkkSchema.parse(amount) });
  };
  return (
    <>
      <SegmentedControl
        aria-label="Money in or out"
        options={DIRECTION_OPTIONS}
        value={value.dir ?? "all"}
        onValueChange={(dir) => {
          onChange({ ...value, dir: dir === "all" ? undefined : dir });
        }}
      />
      <div className="flex gap-2">
        <MoneyBound label="At least" value={value.min} onChange={bound("min")} />
        <MoneyBound label="At most" value={value.max} onChange={bound("max")} />
      </div>
      <ClearButton
        disabled={value.dir === undefined && value.min === undefined && value.max === undefined}
        onClear={() => {
          onChange({});
        }}
      />
    </>
  );
}
