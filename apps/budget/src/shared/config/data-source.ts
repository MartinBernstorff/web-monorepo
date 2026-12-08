import { z } from "zod";

import { SpreadsheetIdSchema } from "../api/google/sheets-client.ts";
import { GoogleClientIdSchema } from "../api/google/token-source.ts";
import { parseJson } from "../lib/json.ts";

const DataSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("sample") }),
  z.object({ kind: z.literal("sheet"), spreadsheetId: SpreadsheetIdSchema }),
]);
export type DataSource = z.infer<typeof DataSourceSchema>;

const DATA_SOURCE_KEY = "budget:data-source";

type ConfigStorage = Pick<Storage, "getItem" | "setItem">;

export function readDataSource(storage: ConfigStorage = window.localStorage): DataSource {
  const parsed = DataSourceSchema.safeParse(parseJson(storage.getItem(DATA_SOURCE_KEY)));
  return parsed.success ? parsed.data : { kind: "sample" };
}

export function writeDataSource(source: DataSource, storage: ConfigStorage = window.localStorage) {
  storage.setItem(DATA_SOURCE_KEY, JSON.stringify(source));
}

function fromEnv<Schema extends z.ZodType>(schema: Schema, value: unknown) {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export const configuredGoogleClientId = fromEnv(
  GoogleClientIdSchema,
  import.meta.env.VITE_GOOGLE_CLIENT_ID,
);

export const configuredSpreadsheetId = fromEnv(
  SpreadsheetIdSchema,
  import.meta.env.VITE_GOOGLE_SPREADSHEET_ID,
);

const SPREADSHEET_URL_ID = /\/spreadsheets\/d\/([\w-]+)/u;

export function spreadsheetIdFromInput(input: string) {
  const fromUrl = SPREADSHEET_URL_ID.exec(input)?.[1];
  const parsed = SpreadsheetIdSchema.safeParse(fromUrl ?? input);
  return parsed.success ? parsed.data : undefined;
}
