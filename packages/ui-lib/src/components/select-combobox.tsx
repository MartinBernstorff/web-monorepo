import { useState } from "react";
import type { ComponentProps, ReactNode } from "react";

import {
  Combobox,
  ComboboxCollection,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "#ui/components/ui/combobox.tsx";
import { cn } from "#ui/lib/utils.ts";

export type SelectComboboxOption<Value extends string> = {
  value: Value;
  label: string;
  leading?: ReactNode;
  group?: string;
};

export type SelectComboboxProps<Value extends string> = Omit<
  ComponentProps<typeof ComboboxInput>,
  "value" | "defaultValue" | "onChange" | "placeholder"
> & {
  options: readonly SelectComboboxOption<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
};

type OptionGroup<Value extends string> = {
  value: string;
  label: string | undefined;
  items: SelectComboboxOption<Value>[];
};

function groupConsecutive<Value extends string>(options: readonly SelectComboboxOption<Value>[]) {
  const groups: OptionGroup<Value>[] = [];
  for (const option of options) {
    const last = groups.at(-1);
    if (last?.label === option.group && last !== undefined) {
      last.items.push(option);
    } else {
      groups.push({ value: String(groups.length), label: option.group, items: [option] });
    }
  }
  return groups;
}

export function SelectCombobox<Value extends string>({
  options,
  value,
  onValueChange,
  onFocus,
  onBlur,
  className,
  ...inputProps
}: SelectComboboxProps<Value>) {
  const [query, setQuery] = useState<string | undefined>();
  const groups = groupConsecutive(options);
  const selected = options.find((option) => option.value === value);
  const selectedLabel = selected?.label ?? "";
  const showLeading = selected?.leading !== undefined && query === undefined;

  return (
    <Combobox
      items={groups}
      value={selected ?? null}
      inputValue={query ?? selectedLabel}
      isItemEqualToValue={(item, other) => item.value === other.value}
      itemToStringValue={(option) => option.value}
      onInputValueChange={(next, details) => {
        if (details.reason === "input-change" || details.reason === "input-clear") {
          setQuery(next);
        }
      }}
      onOpenChange={(open, details) => {
        if (!open) {
          setQuery(undefined);
        } else if (details.reason !== "input-change") {
          setQuery("");
        }
      }}
      onValueChange={(option) => {
        if (option !== null) {
          onValueChange(option.value);
        }
      }}
    >
      <div className="relative w-full">
        {showLeading ? (
          <span className="pointer-events-none absolute start-2.5 top-1/2 z-1 flex -translate-y-1/2">
            {selected?.leading}
          </span>
        ) : undefined}
        <ComboboxInput
          className={cn(showLeading && "**:data-[slot=combobox-input]:ps-8", className)}
          placeholder={selectedLabel}
          onFocus={(event) => {
            setQuery("");
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setQuery(undefined);
            onBlur?.(event);
          }}
          {...inputProps}
        />
      </div>
      <ComboboxPopup>
        <ComboboxEmpty>No matches</ComboboxEmpty>
        <ComboboxList>
          {(group: OptionGroup<Value>) => (
            <ComboboxGroup key={group.value} items={group.items}>
              {group.label === undefined ? undefined : (
                <ComboboxGroupLabel>{group.label}</ComboboxGroupLabel>
              )}
              <ComboboxCollection>
                {(option: SelectComboboxOption<Value>) => (
                  <ComboboxItem key={option.value} value={option}>
                    {option.leading === undefined ? (
                      option.label
                    ) : (
                      <span className="flex min-w-0 items-center gap-2">
                        {option.leading}
                        <span className="truncate">{option.label}</span>
                      </span>
                    )}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}
