import { GB } from "chrono-node/en";

import { IsoDateSchema } from "#ui/lib/iso-date.ts";
import type { IsoDate } from "#ui/lib/iso-date.ts";

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;

function toIsoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function parseDateText(text: string, today: IsoDate): IsoDate | null {
  const match = ISO_DATE_PATTERN.exec(today);
  if (match === null) {
    return null;
  }
  const reference = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  const parsed = GB.parseDate(text, reference);
  return parsed === null ? null : IsoDateSchema.parse(toIsoDate(parsed));
}
