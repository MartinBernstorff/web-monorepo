import { z } from "zod";

export const VisitorNameSchema = z.string().trim().min(1).brand<"VisitorName">();
export type VisitorName = z.infer<typeof VisitorNameSchema>;
