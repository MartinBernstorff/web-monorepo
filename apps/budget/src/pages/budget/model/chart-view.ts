import { z } from "zod";

import { AccountIdSchema } from "../../../entities/budget/index.ts";
import { MonthRangeSchema } from "./history.ts";

export const SeriesKeySchema = z.union([z.literal("other"), AccountIdSchema]);
export type SeriesKey = z.infer<typeof SeriesKeySchema>;

export const ChartViewSchema = z.object({
  range: MonthRangeSchema.optional(),
  accounts: z.array(SeriesKeySchema).optional(),
});
export type ChartView = z.infer<typeof ChartViewSchema>;
export type ChartViewChange = (view: ChartView) => void;
