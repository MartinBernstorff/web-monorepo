import type { ISODateString } from "@astryxdesign/core/Calendar";
import { DateInput } from "@astryxdesign/core/DateInput";
import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import type { ReactElement, Ref } from "react";

import { parseDateText } from "#ui/lib/date-text.ts";

function isIsoDateString(value: string): value is ISODateString {
  return /^\d{4}-\d{2}-\d{2}$/u.test(value);
}

function removeCalendarButtonFromTabOrder(wrapper: HTMLDivElement | null) {
  const button = wrapper?.querySelector("[role=combobox]")?.previousElementSibling;
  if (button instanceof HTMLButtonElement) {
    button.tabIndex = -1;
  }
}

export type DateFieldProps = {
  label: string;
  value: string | undefined;
  onValueChange: (value: string | undefined) => void;
  today: string;
  size?: "sm" | "md" | "lg";
  ref?: Ref<HTMLInputElement> | undefined;
};

export function DateField({
  label,
  value,
  onValueChange,
  today,
  size = "md",
  ref,
}: DateFieldProps): ReactElement {
  return (
    <div className="astryx-tokens" ref={removeCalendarButtonFromTabOrder}>
      <InternationalizationProvider locale="en-GB">
        <DateInput
          ref={ref ?? null}
          label={label}
          value={value !== undefined && isIsoDateString(value) ? value : undefined}
          onChange={onValueChange}
          onEntryErrorChange={(error) => {
            if (error?.kind !== "unreadable" && error?.kind !== "incomplete") {
              return;
            }
            const parsed = parseDateText(error.text, today);
            if (parsed !== null) {
              onValueChange(parsed);
            }
          }}
          onFocus={(event) => {
            event.currentTarget.select();
          }}
          size={size}
          format="date"
          weekStartsOn="mon"
          width="100%"
          controlClassName="min-w-0"
        />
      </InternationalizationProvider>
    </div>
  );
}
