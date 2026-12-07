import { useRef, useState } from "react";
import type { ReactElement } from "react";

import { Input } from "#ui/components/ui/input.tsx";
import type { InputProps } from "#ui/components/ui/input.tsx";
import { formatDkkInput, parseDkkInput } from "#ui/lib/money.ts";

export type MoneyFieldProps = Omit<
  InputProps,
  "value" | "defaultValue" | "onChange" | "onValueChange" | "type" | "nativeInput"
> & {
  value: number;
  onValueChange: (value: number) => void;
};

export function MoneyField({
  value,
  onValueChange,
  onFocus,
  onBlur,
  onKeyDown,
  ...props
}: MoneyFieldProps): ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  const discardOnBlur = useRef(false);

  return (
    <Input
      nativeInput
      inputMode="numeric"
      autoComplete="off"
      value={draft ?? formatDkkInput(value)}
      aria-invalid={draft !== null && parseDkkInput(draft) === null ? true : undefined}
      onFocus={(event) => {
        discardOnBlur.current = false;
        setDraft(formatDkkInput(value));
        event.currentTarget.select();
        onFocus?.(event);
      }}
      onChange={(event) => {
        setDraft(event.currentTarget.value);
      }}
      onBlur={(event) => {
        setDraft(null);
        const parsed = parseDkkInput(event.currentTarget.value);
        if (!discardOnBlur.current && parsed !== null && parsed !== value) {
          onValueChange(parsed);
        }
        onBlur?.(event);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          discardOnBlur.current = true;
          event.currentTarget.blur();
        } else if (event.key === "Enter") {
          event.currentTarget.blur();
        }
        onKeyDown?.(event);
      }}
      {...props}
    />
  );
}
