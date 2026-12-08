import { z } from "zod";

export const IsoDateSchema = z.iso.date().brand<"IsoDate">();
export type IsoDate = z.infer<typeof IsoDateSchema>;

const dateFormat = new Intl.DateTimeFormat("da-DK", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function formatIsoDate(isoDate: IsoDate) {
  const [year = 0, month = 1, day = 1] = isoDate.split("-").map(Number);
  return dateFormat.format(new Date(year, month - 1, day));
}
