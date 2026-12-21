import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { useRef, useState } from "react";
import type { ReactNode } from "react";

import { ComboboxEmpty, ComboboxItem, ComboboxList } from "#ui/components/ui/combobox.tsx";
import { Input } from "#ui/components/ui/input.tsx";
import { Kbd } from "#ui/components/ui/kbd.tsx";
import { useIsMobile } from "#ui/hooks/use-is-mobile.ts";

const NUMBER_HOTKEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export type PickerOption<Value extends string> = {
  value: Value;
  label: string;
  leading?: ReactNode;
  detail?: ReactNode;
};

export type PickerPopoverProps<Value extends string> = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchor: Element | null;
  placeholder: string;
  options: readonly PickerOption<Value>[];
  selected: readonly Value[];
  onPick: (value: Value) => void;
  closeOnPick?: boolean;
  numberHotkeys?: boolean;
};

function pickedValue<Value extends string>(
  previous: readonly Value[],
  next: readonly PickerOption<Value>[],
) {
  const nextValues = new Set(next.map((option) => option.value));
  const added = next.find((option) => !previous.includes(option.value));
  if (added !== undefined) {
    return added.value;
  }
  return previous.find((value) => !nextValues.has(value));
}

export function PickerPopover<Value extends string>({
  open,
  onOpenChange,
  anchor,
  placeholder,
  options,
  selected,
  onPick,
  closeOnPick = true,
  numberHotkeys = false,
}: PickerPopoverProps<Value>) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const isMobile = useIsMobile();
  const selectedOptions = options.filter((option) => selected.includes(option.value));
  const numberedOptions = numberHotkeys ? options.slice(0, NUMBER_HOTKEYS.length) : [];

  const pick = (value: Value) => {
    onPick(value);
    if (closeOnPick) {
      setQuery("");
      onOpenChange(false);
    }
  };

  useHotkeys(
    numberedOptions.map((option, index) => ({
      hotkey: NUMBER_HOTKEYS[index] ?? "1",
      callback: () => {
        pick(option.value);
      },
    })),
    { enabled: open, ignoreInputs: false, preventDefault: true },
  );

  return (
    <ComboboxPrimitive.Root
      multiple
      autoHighlight
      items={options}
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setQuery("");
        }
        onOpenChange(next);
      }}
      inputValue={query}
      onInputValueChange={(next, details) => {
        if (details.reason !== "input-clear" || details.isItemPress !== true) {
          setQuery(next);
        }
      }}
      value={selectedOptions}
      isItemEqualToValue={(item, other) => item.value === other.value}
      itemToStringLabel={(option) => option.label}
      onValueChange={(next) => {
        const value = pickedValue(selected, next);
        if (value !== undefined) {
          pick(value);
        }
      }}
    >
      <ComboboxPrimitive.Portal>
        <ComboboxPrimitive.Positioner
          anchor={anchor}
          align="start"
          side="bottom"
          sideOffset={4}
          className="z-50 select-none"
          data-slot="picker-positioner"
        >
          <ComboboxPrimitive.Popup
            aria-label={placeholder}
            initialFocus={inputRef}
            className="grid max-h-[min(var(--available-height),23rem)] w-80 grid-rows-[auto_auto_minmax(0,1fr)] overflow-hidden rounded-lg border bg-popover text-foreground shadow-lg/5"
            data-slot="picker-popup"
          >
            <div className="border-b p-1">
              <ComboboxPrimitive.Input
                ref={inputRef}
                placeholder={placeholder}
                render={
                  <Input
                    nativeInput
                    className="border-transparent shadow-none before:hidden"
                    size="sm"
                  />
                }
              />
            </div>
            <ComboboxEmpty>No matches</ComboboxEmpty>
            <ComboboxList>
              {(option: PickerOption<Value>) => {
                const hotkey = NUMBER_HOTKEYS[numberedOptions.indexOf(option)];
                return (
                  <ComboboxItem key={option.value} value={option}>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      {option.leading}
                      <span className="truncate">{option.label}</span>
                      {option.detail === undefined ? undefined : (
                        <span className="truncate text-muted-foreground text-xs">
                          {option.detail}
                        </span>
                      )}
                      {hotkey === undefined || isMobile ? undefined : (
                        <Kbd aria-hidden="true" className="ms-auto">
                          {hotkey}
                        </Kbd>
                      )}
                    </span>
                  </ComboboxItem>
                );
              }}
            </ComboboxList>
          </ComboboxPrimitive.Popup>
        </ComboboxPrimitive.Positioner>
      </ComboboxPrimitive.Portal>
    </ComboboxPrimitive.Root>
  );
}
