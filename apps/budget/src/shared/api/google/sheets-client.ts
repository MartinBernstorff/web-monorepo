import { z } from "zod";

import { SignedOutError } from "./signed-out-error.ts";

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
  readRanges: (ranges: readonly A1Range[], render: ValueRender) => Promise<string[][][]>;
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
const BatchValuesResponseSchema = z.object({
  valueRanges: z.array(ValuesResponseSchema).default([]),
});
const ErrorResponseSchema = z.object({ error: z.object({ message: z.string() }) });

const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const UNAUTHORIZED = 401;
const RATE_LIMITED = 429;
const RETRY_DEADLINE_MS = 15_000;
const FIRST_RETRY_DELAY_MS = 500;
const RANGES_PER_BATCH_GET = 100;

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const renderOption = (render: ValueRender) =>
  render === "formatted" ? "FORMATTED_VALUE" : "UNFORMATTED_VALUE";

const cellStrings = (values: CellValue[][]) => values.map((row) => row.map(String));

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

  async function send(path: string, init: { method: "GET" | "POST"; body?: unknown }) {
    const token = await tokens.getAccessToken();
    return fetch(`${base}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: init.body === undefined ? null : JSON.stringify(init.body),
    });
  }

  async function sendWithRetries(
    path: string,
    init: { method: "GET" | "POST"; body?: unknown },
    deadline = Date.now() + RETRY_DEADLINE_MS,
    delay = FIRST_RETRY_DELAY_MS,
  ): Promise<Response> {
    const response = await send(path, init);
    if (response.status !== RATE_LIMITED || Date.now() >= deadline) {
      return response;
    }
    const jittered = delay / 2 + Math.random() * (delay / 2);
    await sleep(Math.min(jittered, deadline - Date.now()));
    return sendWithRetries(path, init, deadline, delay * 2);
  }

  async function request(path: string, init: { method: "GET" | "POST"; body?: unknown }) {
    const response = await sendWithRetries(path, init);
    const json: unknown = await response.json().catch(() => {});
    if (!response.ok) {
      if (response.status === UNAUTHORIZED) {
        tokens.invalidate();
        throw new SignedOutError();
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
      const json = await request(
        `/values/${encodeURIComponent(range)}?valueRenderOption=${renderOption(render)}`,
        { method: "GET" },
      );
      return cellStrings(ValuesResponseSchema.parse(json).values);
    },
    readRanges: async (ranges, render) => {
      const batches = Array.from(
        { length: Math.ceil(ranges.length / RANGES_PER_BATCH_GET) },
        (_, index) =>
          ranges.slice(index * RANGES_PER_BATCH_GET, (index + 1) * RANGES_PER_BATCH_GET),
      );
      const results = await Promise.all(
        batches.map(async (batch) => {
          const query = new URLSearchParams([
            ["valueRenderOption", renderOption(render)],
            ...batch.map((range) => ["ranges", range]),
          ]);
          const json = await request(`/values:batchGet?${query}`, { method: "GET" });
          return BatchValuesResponseSchema.parse(json).valueRanges.map((valueRange) =>
            cellStrings(valueRange.values),
          );
        }),
      );
      return results.flat();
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
