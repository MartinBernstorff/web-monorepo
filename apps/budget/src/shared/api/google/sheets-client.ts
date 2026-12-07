import { z } from "zod";

export const SpreadsheetIdSchema = z.string().trim().min(1).brand<"SpreadsheetId">();
export type SpreadsheetId = z.infer<typeof SpreadsheetIdSchema>;

export const SheetTitleSchema = z.string().min(1).brand<"SheetTitle">();
export type SheetTitle = z.infer<typeof SheetTitleSchema>;

export const SheetIdSchema = z.number().int().brand<"SheetId">();
export type SheetId = z.infer<typeof SheetIdSchema>;

export const A1RangeSchema = z.string().min(1).brand<"A1Range">();
export type A1Range = z.infer<typeof A1RangeSchema>;

export const AccessTokenSchema = z.string().min(1).brand<"AccessToken">();
export type AccessToken = z.infer<typeof AccessTokenSchema>;

const CellValueSchema = z.union([z.string(), z.number(), z.boolean()]);
export type CellValue = z.infer<typeof CellValueSchema>;
export type SheetRow = readonly CellValue[];
export type SheetTab = { title: SheetTitle; sheetId: SheetId };
export type ValueRender = "formatted" | "unformatted";
export type RowsUpdate = { range: A1Range; rows: readonly SheetRow[] };

export type SheetsClient = {
  listTabs: () => Promise<SheetTab[]>;
  addTab: (title: SheetTitle) => Promise<SheetTab>;
  readRows: (range: A1Range, render: ValueRender) => Promise<string[][]>;
  updateRows: (updates: readonly RowsUpdate[]) => Promise<void>;
  appendRows: (range: A1Range, rows: readonly SheetRow[]) => Promise<void>;
  deleteRows: (sheetId: SheetId, rowIndexes: readonly number[]) => Promise<void>;
};

export type AccessTokenSource = {
  getAccessToken: () => Promise<AccessToken>;
  invalidate: () => void;
};

export function a1Range(title: SheetTitle, cells?: string) {
  const quoted = `'${title.replaceAll("'", "''")}'`;
  return A1RangeSchema.parse(cells === undefined ? quoted : `${quoted}!${cells}`);
}

export class SheetsApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "SheetsApiError";
    this.status = status;
  }
}

const SheetPropertiesSchema = z.object({ sheetId: SheetIdSchema, title: SheetTitleSchema });
const ListTabsResponseSchema = z.object({
  sheets: z.array(z.object({ properties: SheetPropertiesSchema })).default([]),
});
const AddTabResponseSchema = z.object({
  replies: z.tuple([z.object({ addSheet: z.object({ properties: SheetPropertiesSchema }) })]),
});
const ValuesResponseSchema = z.object({
  values: z.array(z.array(CellValueSchema)).default([]),
});
const ErrorResponseSchema = z.object({ error: z.object({ message: z.string() }) });

const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";

export function createGoogleSheetsClient({
  spreadsheetId,
  tokens,
  fetch = globalThis.fetch,
}: {
  spreadsheetId: SpreadsheetId;
  tokens: AccessTokenSource;
  fetch?: typeof globalThis.fetch;
}): SheetsClient {
  const base = `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}`;

  async function request(path: string, init: { method: "GET" | "POST"; body?: unknown }) {
    const token = await tokens.getAccessToken();
    const response = await fetch(`${base}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: init.body === undefined ? null : JSON.stringify(init.body),
    });
    const json: unknown = await response.json().catch(() => {});
    if (!response.ok) {
      if (response.status === 401) {
        tokens.invalidate();
      }
      const parsedError = ErrorResponseSchema.safeParse(json);
      throw new SheetsApiError(
        response.status,
        parsedError.success ? parsedError.data.error.message : response.statusText,
      );
    }
    return json;
  }

  const batchUpdate = (requests: readonly unknown[]) =>
    request(":batchUpdate", { method: "POST", body: { requests } });

  return {
    listTabs: async () => {
      const json = await request("?fields=sheets.properties(sheetId,title)", { method: "GET" });
      return ListTabsResponseSchema.parse(json).sheets.map((sheet) => sheet.properties);
    },
    addTab: async (title) => {
      const json = await batchUpdate([{ addSheet: { properties: { title } } }]);
      return AddTabResponseSchema.parse(json).replies[0].addSheet.properties;
    },
    readRows: async (range, render) => {
      const option = render === "formatted" ? "FORMATTED_VALUE" : "UNFORMATTED_VALUE";
      const json = await request(
        `/values/${encodeURIComponent(range)}?valueRenderOption=${option}`,
        { method: "GET" },
      );
      return ValuesResponseSchema.parse(json).values.map((row) => row.map(String));
    },
    updateRows: async (updates) => {
      if (updates.length === 0) {
        return;
      }
      await request("/values:batchUpdate", {
        method: "POST",
        body: {
          valueInputOption: "RAW",
          data: updates.map((update) => ({ range: update.range, values: update.rows })),
        },
      });
    },
    appendRows: async (range, rows) => {
      if (rows.length === 0) {
        return;
      }
      await request(
        `/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        { method: "POST", body: { values: rows } },
      );
    },
    deleteRows: async (sheetId, rowIndexes) => {
      if (rowIndexes.length === 0) {
        return;
      }
      const descending = [...new Set(rowIndexes)].toSorted((a, b) => b - a);
      await batchUpdate(
        descending.map((index) => ({
          deleteDimension: {
            range: { sheetId, dimension: "ROWS", startIndex: index, endIndex: index + 1 },
          },
        })),
      );
    },
  };
}
