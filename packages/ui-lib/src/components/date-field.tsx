import type { ISODateString } from "@astryxdesign/core/Calendar";
import { DateInput } from "@astryxdesign/core/DateInput";
import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import type { ReactElement, Ref } from "react";

import { parseDateText } from "#ui/lib/date-text.ts";
import { IsoDateSchema } from "#ui/lib/iso-date.ts";
import type { IsoDate } from "#ui/lib/iso-date.ts";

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
  value: IsoDate | undefined;
  onValueChange: (value: IsoDate | undefined) => void;
  today: IsoDate;
  size?: "sm" | "md" | "lg";
  isLabelHidden?: boolean;
  ref?: Ref<HTMLInputElement> | undefined;
};

export function DateField({
  label,
  value,
  onValueChange,
  today,
  size = "md",
  isLabelHidden = false,
  ref,
}: DateFieldProps): ReactElement {
  return (
    <div className="astryx-tokens" ref={removeCalendarButtonFromTabOrder}>
      <InternationalizationProvider locale="en-GB">
        <DateInput
          ref={ref ?? null}
          label={label}
          isLabelHidden={isLabelHidden}
          value={value !== undefined && isIsoDateString(value) ? value : undefined}
          onChange={(next) => {
            const parsed = IsoDateSchema.safeParse(next);
            onValueChange(parsed.success ? parsed.data : undefined);
          }}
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
