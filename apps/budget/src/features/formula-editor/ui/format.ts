import { formatUnit } from "../../../entities/budget/index.ts";
import type { Quantity } from "../../../entities/budget/index.ts";

const MAGNITUDE_FORMAT = new Intl.NumberFormat("da-DK", { maximumFractionDigits: 4 });

export function formatMagnitude(value: number) {
  return MAGNITUDE_FORMAT.format(Math.abs(value) >= 100 ? Math.round(value) : value);
}

export function formatQuantity({ value, unit }: Quantity) {
  const text = formatUnit(unit);
  return text === "" ? formatMagnitude(value) : `${formatMagnitude(value)} ${text}`;
}
