import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import type { ReactElement, ReactNode } from "react";

import { cn } from "#ui/lib/utils.ts";

export type SegmentedControlOption<Value extends string> = {
  value: Value;
  label: ReactNode;
};

export type SegmentedControlProps<Value extends string> = {
  "aria-label": string;
  options: readonly SegmentedControlOption<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
  className?: string;
};

export function SegmentedControl<Value extends string>({
  options,
  value,
  onValueChange,
  className,
  ...props
}: SegmentedControlProps<Value>): ReactElement {
  return (
    <ToggleGroup
      data-slot="segmented-control"
      aria-label={props["aria-label"]}
      value={[value]}
      onValueChange={(next) => {
        const selected = options.find((option) => next.includes(option.value));
        if (selected !== undefined) {
          onValueChange(selected.value);
        }
      }}
      className={cn("inline-flex rounded-lg bg-muted p-0.5", className)}
    >
      {options.map((option) => (
        <Toggle
          key={option.value}
          value={option.value}
          className="cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-pressed:bg-background data-pressed:font-medium data-pressed:text-foreground data-pressed:shadow-xs/5 sm:text-xs"
        >
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
