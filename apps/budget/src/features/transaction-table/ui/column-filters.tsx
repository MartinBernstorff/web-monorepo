import type { Ref } from "react";
import {
  DateField,
  Input,
  SegmentedControl,
  formatDkkInput,
  parseDkkInput,
} from "@web-monorepo/ui-lib";

import { DkkSchema, IsoDateSchema } from "../../../entities/budget/index.ts";
import type { IsoDate } from "../../../entities/budget/index.ts";
import { FilterClearButton } from "../../../shared/ui/data-table/index.ts";
import type { AmountFilter, DateRange, Direction } from "../model/view.ts";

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
      <FilterClearButton
        disabled={value.from === undefined && value.to === undefined}
        onClear={() => {
          onChange({});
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
      <FilterClearButton
        disabled={value.dir === undefined && value.min === undefined && value.max === undefined}
        onClear={() => {
          onChange({});
        }}
      />
    </>
  );
}
