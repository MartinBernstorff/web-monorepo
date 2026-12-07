import { describe, expect, test, vi } from "vitest";

import { SignedOutError, createFakeSheetsClient } from "../../../shared/api/index.ts";
import type { SheetRow } from "../../../shared/api/index.ts";
import { CategorySchema, TransactionSchema } from "../model/schemas.ts";
import { createBudgetCollections } from "./collections.ts";
import { MONTHLY_TAB_TITLE } from "./monthly-tab.ts";
import { createSheetConnection, createSheetSync, syncWithSheet } from "./sheet-sync.ts";
import { APP_TABLES, categoriesTable, transactionsTable } from "./sheet-tables.ts";

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
  };
}

const MONTHLY_ROWS = [
  ["Expenses", "", "", " Budget", " Overkategori"],
  ["Months in period", "", "", "", ""],
  ["Husleje", "", "", " kr 5.000 ", "    Hjemshusleje"],
  ["Dagligvarer", "", "", " kr 1.700 ", " Mad"],
];

function setup({
  storage = memoryStorage(),
  tabs = { [MONTHLY_TAB_TITLE]: MONTHLY_ROWS },
}: {
  storage?: ReturnType<typeof memoryStorage>;
  tabs?: Record<string, readonly SheetRow[]>;
} = {}) {
  const fake = createFakeSheetsClient(tabs);
  const onWriteError = vi.fn<(error: unknown) => void>();
  const connection = createSheetConnection(fake.client, onWriteError);
  const collections = createBudgetCollections({
    storage,
    storageKeyPrefix: "sheet",
    sheet: connection,
  });
  return { fake, storage, collections, onWriteError };
}

async function syncedSetup() {
  const context = setup();
  await syncWithSheet(context.collections, context.fake.client);
  return context;
}

function sheetRows(fake: ReturnType<typeof createFakeSheetsClient>, title: string) {
  const rows = fake.rows(title);
  if (rows === undefined) {
    throw new Error(`Missing tab ${title}`);
  }
  return rows;
}

const cachedCategories = (storage: ReturnType<typeof memoryStorage>) =>
  storage.items.get("sheet:categories") ?? "";

describe("syncWithSheet", () => {
  test("creates the app tabs with headers and seeds categories from Monthly without writing it", async () => {
    const { fake, collections } = setup();

    await syncWithSheet(collections, fake.client);

    for (const table of APP_TABLES) {
      expect(fake.rows(table.title)?.[0]).toEqual(table.headers);
    }
    expect(fake.rows(MONTHLY_TAB_TITLE)).toEqual(MONTHLY_ROWS);
    expect(fake.rows(categoriesTable.title)).toHaveLength(3);
    expect(
      [...collections.categories.values()]
        .toSorted((a, b) => a.sheetOrder - b.sheetOrder)
        .map(({ name, parent, budgets }) => [name, parent, budgets.martin]),
    ).toEqual([
      ["Husleje", "Hjemshusleje", 5000],
      ["Dagligvarer", "Mad", 1700],
    ]);
  });

  test("does not reseed categories once the categories tab has rows", async () => {
    const { fake, collections } = setup();
    await syncWithSheet(collections, fake.client);
    fake.rows(MONTHLY_TAB_TITLE)?.push(["Internet", "", "", " kr 100 ", " Hjemudgift"]);

    await syncWithSheet(collections, fake.client);

    expect(collections.categories.size).toBe(2);
  });

  test("the cache renders the last synced rows without touching the sheet", async () => {
    const storage = memoryStorage();
    const first = setup({ storage });
    await syncWithSheet(first.collections, first.fake.client);

    const second = setup({ storage, tabs: {} });
    await second.collections.categories.preload();

    expect(second.collections.categories.size).toBe(2);
    expect(second.fake.control.calls).toBe(0);
  });

  test("pulling applies rows added, edited and removed in the sheet to the cache", async () => {
    const { fake, collections, storage } = setup();
    await syncWithSheet(collections, fake.client);
    const rows = sheetRows(fake, categoriesTable.title);
    rows[1] = ["husleje", "Husleje", "Hjemshusleje", "fixed", "1m", 5500, 0, 0, 0];
    rows.splice(2, 1);
    rows.push(["internet", "Internet", "Hjemudgift", "fixed", "1m", 100, 0, 0, 2]);

    await syncWithSheet(collections, fake.client);

    expect([...collections.categories.keys()].toSorted()).toEqual(["husleje", "internet"]);
    expect(
      collections.categories.get(CategorySchema.shape.id.parse("husleje"))?.budgets.martin,
    ).toBe(5500);
    expect(cachedCategories(storage)).toContain("internet");
    expect(cachedCategories(storage)).not.toContain("dagligvarer");
  });
  test("a duplicated key keeps the first row and counts the rest as skipped", async () => {
    const { fake, collections } = setup({
      tabs: {
        [categoriesTable.title]: [
          categoriesTable.headers,
          ["husleje", "Husleje", "Hjemshusleje", "fixed", "1m", 5000, 0, 0, 0],
          ["husleje", "Husleje", "Hjemshusleje", "fixed", "1m", 9999, 0, 0, 1],
        ],
      },
    });

    const result = await syncWithSheet(collections, fake.client);

    expect(result.skippedRows).toBe(1);
    expect(
      collections.categories.get(CategorySchema.shape.id.parse("husleje"))?.budgets.martin,
    ).toBe(5000);
  });

  test("does not reseed categories when every categories row fails to parse", async () => {
    const { fake, collections } = setup({
      tabs: {
        [MONTHLY_TAB_TITLE]: MONTHLY_ROWS,
        [categoriesTable.title]: [
          categoriesTable.headers,
          ["husleje", "Husleje", "Hjemshusleje", "not-a-type", "1m", 5000, 0, 0, 0],
        ],
      },
    });

    const result = await syncWithSheet(collections, fake.client);

    expect(fake.rows(categoriesTable.title)).toHaveLength(2);
    expect(result.skippedRows).toBe(1);
  });

  test("a sheet row that stops parsing keeps its cached copy", async () => {
    const { fake, collections } = await syncedSetup();
    const rows = sheetRows(fake, categoriesTable.title);
    rows[1] = ["husleje", "Husleje", "Hjemshusleje", "fixed", "1m", "lots", 0, 0, 0];

    const result = await syncWithSheet(collections, fake.client);

    expect(result.skippedRows).toBe(1);
    expect(
      collections.categories.get(CategorySchema.shape.id.parse("husleje"))?.budgets.martin,
    ).toBe(5000);
  });

  test("reads date cells rendered as serial numbers", async () => {
    const { fake, collections } = setup({
      tabs: {
        [transactionsTable.title]: [
          transactionsTable.headers,
          ["t1", 46362, "Netto", 387, "", "faelles", ""],
        ],
      },
    });

    const result = await syncWithSheet(collections, fake.client);

    expect(result.skippedRows).toBe(0);
    expect(collections.transactions.get(TransactionSchema.shape.id.parse("t1"))?.date).toBe(
      "2026-12-06",
    );
  });
});

describe("createSheetSync", () => {
  test("a sync without a Google session reports signed out rather than an error", async () => {
    const { fake, collections } = setup();
    const connection = createSheetConnection({
      ...fake.client,
      listTabs: () => Promise.reject(new SignedOutError()),
    });
    const sync = createSheetSync({ collections, connection, signIn: () => Promise.resolve() });

    await sync.syncNow();

    expect(sync.getStatus()).toEqual({ kind: "signed-out" });
  });
});

describe("writes", () => {
  const huslejeId = CategorySchema.shape.id.parse("husleje");

  test("an edit shows immediately and then lands in its sheet row and the cache", async () => {
    const { fake, collections, storage } = await syncedSetup();

    const transaction = collections.categories.update(huslejeId, (draft) => {
      draft.budgets.martin = 6000;
    });

    expect(collections.categories.get(huslejeId)?.budgets.martin).toBe(6000);
    await transaction.when("settled");
    expect(fake.rows(categoriesTable.title)?.[1]?.[5]).toBe(6000);
    expect(fake.rows(categoriesTable.title)).toHaveLength(3);
    expect(cachedCategories(storage)).toContain("6000");
  });

  test("a failed sheet write rolls back the edit and leaves the cache untouched", async () => {
    const { fake, collections, storage, onWriteError } = await syncedSetup();
    const cacheBefore = cachedCategories(storage);
    fake.control.failWrites = true;

    const transaction = collections.categories.update(huslejeId, (draft) => {
      draft.budgets.martin = 6000;
    });
    expect(collections.categories.get(huslejeId)?.budgets.martin).toBe(6000);

    await expect(transaction.when("settled")).rejects.toThrow("unavailable");
    expect(collections.categories.get(huslejeId)?.budgets.martin).toBe(5000);
    expect(cachedCategories(storage)).toBe(cacheBefore);
    expect(fake.rows(categoriesTable.title)?.[1]?.[5]).toBe(5000);
    expect(onWriteError).toHaveBeenCalledOnce();
  });

  test("inserts append rows and deletes remove them", async () => {
    const { fake, collections } = await syncedSetup();
    const transaction = TransactionSchema.parse({
      id: "t1",
      date: "2026-12-06",
      description: "Netto",
      amount: 387,
      categoryId: null,
      accountId: "faelles",
      counterpartAccountId: null,
    });

    await collections.transactions.insert(transaction).when("settled");
    expect(fake.rows(transactionsTable.title)).toEqual([
      transactionsTable.headers,
      transactionsTable.toCells(transaction),
    ]);

    await collections.transactions.delete(transaction.id).when("settled");
    expect(fake.rows(transactionsTable.title)).toEqual([transactionsTable.headers]);
  });
});
