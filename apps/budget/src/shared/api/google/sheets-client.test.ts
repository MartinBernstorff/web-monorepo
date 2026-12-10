import { expect, onTestFinished, test, vi } from "vitest";

import {
  AccessTokenSchema,
  SheetTitleSchema,
  SheetsApiError,
  SpreadsheetIdSchema,
  a1Range,
  createGoogleSheetsClient,
} from "./sheets-client.ts";
import { SignedOutError } from "./signed-out-error.ts";

function clientWith(fetch: typeof globalThis.fetch, invalidate = () => {}) {
  return createGoogleSheetsClient({
    spreadsheetId: SpreadsheetIdSchema.parse("sheet"),
    tokens: {
      getAccessToken: () => Promise.resolve(AccessTokenSchema.parse("token")),
      invalidate,
    },
    fetch,
  });
}

const respondingWith = (respond: (url: URL) => Response) =>
  vi.fn<typeof globalThis.fetch>((input) => Promise.resolve(respond(new URL(String(input)))));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const rateLimited = () => json({ error: { message: "Quota exceeded" } }, 429);

function useFakeTimers() {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

const range = a1Range(SheetTitleSchema.parse("Ledger"), "1:1");

test("reading many ranges takes one request per hundred ranges, in order", async () => {
  const fetch = respondingWith((url) =>
    json({ valueRanges: url.searchParams.getAll("ranges").map((r) => ({ values: [[r]] })) }),
  );
  const client = clientWith(fetch);
  const ranges = Array.from({ length: 150 }, (_, index) =>
    a1Range(SheetTitleSchema.parse("Ledger"), `${index + 1}:${index + 1}`),
  );

  const result = await client.readRanges(ranges, "unformatted");

  expect(fetch).toHaveBeenCalledTimes(2);
  expect(result).toEqual(ranges.map((r) => [[r]]));
});

test("rate-limited requests are retried until they succeed", async () => {
  useFakeTimers();
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(rateLimited())
    .mockResolvedValueOnce(rateLimited())
    .mockResolvedValueOnce(json({ values: [["Konto"]] }));
  const client = clientWith(fetch);

  const result = client.readRows(range, "unformatted");
  await vi.runAllTimersAsync();

  await expect(result).resolves.toEqual([["Konto"]]);
  expect(fetch).toHaveBeenCalledTimes(3);
});

test("rate-limited requests give up after 15 seconds of retrying", async () => {
  useFakeTimers();
  const fetch = respondingWith(rateLimited);
  const client = clientWith(fetch);
  const start = Date.now();

  const result = client.readRows(range, "unformatted").catch((error: unknown) => error);
  await vi.runAllTimersAsync();

  expect(await result).toEqual(new SheetsApiError(429, "Quota exceeded"));
  expect(Date.now() - start).toBe(15_000);
  expect(fetch.mock.calls.length).toBeGreaterThan(2);
});

test("a rejected token is dropped and reads as signed out", async () => {
  const invalidate = vi.fn<() => void>();
  const client = clientWith(
    respondingWith(() => json({ error: { message: "Invalid Credentials" } }, 401)),
    invalidate,
  );

  await expect(client.readRows(range, "unformatted")).rejects.toBeInstanceOf(SignedOutError);
  expect(invalidate).toHaveBeenCalledOnce();
});
