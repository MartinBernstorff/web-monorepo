import { describe, expect, test, vi } from "vitest";

import {
  SheetTitleSchema,
  SheetsApiError,
  SignedOutError,
  SpreadsheetIdSchema,
  createFakeSheetsClient,
} from "../../../shared/api/index.ts";
import type { SheetRow } from "../../../shared/api/index.ts";
import { AccountSchema, CategorySchema, NO_NOTE, TransactionNoteSchema } from "../model/schemas.ts";
import { createBudgetCollections } from "./collections.ts";
import { LEDGER_HEADERS, SheetChangedError } from "./ledger.ts";
import type { LedgerTab } from "./ledger.ts";
import { MONTHLY_TAB_TITLE } from "./monthly-tab.ts";
import { createSheetSync, syncWithSheet } from "./sheet-sync.ts";
import { createSheetConnection } from "./sheet-writes.ts";
import {
  APP_TABLES,
  accountsTable,
  budgetLinesTable,
  categoriesTable,
  inputsTable,
  scenariosTable,
} from "./sheet-tables.ts";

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
  await syncWithSheet(context.collections, context.fake.client, []);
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

    await syncWithSheet(collections, fake.client, []);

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
    await syncWithSheet(collections, fake.client, []);
    fake.rows(MONTHLY_TAB_TITLE)?.push(["Internet", "", "", " kr 100 ", " Hjemudgift"]);

    await syncWithSheet(collections, fake.client, []);

    expect(collections.categories.size).toBe(2);
  });

  test("the cache renders the last synced rows without touching the sheet", async () => {
    const storage = memoryStorage();
    const first = setup({ storage });
    await syncWithSheet(first.collections, first.fake.client, []);

    const second = setup({ storage, tabs: {} });
    await second.collections.categories.preload();

    expect(second.collections.categories.size).toBe(2);
    expect(second.fake.control.calls).toBe(0);
  });

  test("pulling applies rows added, edited and removed in the sheet to the cache", async () => {
    const { fake, collections, storage } = setup();
    await syncWithSheet(collections, fake.client, []);
    const rows = sheetRows(fake, categoriesTable.title);
    rows[1] = ["husleje", "Husleje", "Hjemshusleje", "fixed", "1m", 5500, 0, 0, 0];
    rows.splice(2, 1);
    rows.push(["internet", "Internet", "Hjemudgift", "fixed", "1m", 100, 0, 0, 2]);

    await syncWithSheet(collections, fake.client, []);

    expect([...collections.categories.keys()].toSorted()).toEqual(["husleje", "internet"]);
    expect(
      collections.categories.get(CategorySchema.shape.id.parse("husleje"))?.budgets.martin,
    ).toBe(5500);
    expect(cachedCategories(storage)).toContain("internet");
    expect(cachedCategories(storage)).not.toContain("dagligvarer");
  });
  test("categories and scenarios tabs from older versions get their new headers", async () => {
    const { fake, collections } = setup({
      tabs: {
        [categoriesTable.title]: [
          categoriesTable.headers.slice(0, -1),
          ["husleje", "Husleje", "Hjemshusleje", "fixed", "1m", 5000, 0, 0, 0],
        ],
        [scenariosTable.title]: [scenariosTable.headers.slice(0, -1)],
      },
    });

    await syncWithSheet(collections, fake.client, []);

    expect(fake.rows(categoriesTable.title)?.[0]).toEqual(categoriesTable.headers);
    expect(fake.rows(scenariosTable.title)?.[0]).toEqual(scenariosTable.headers);
    expect(collections.categories.get(CategorySchema.shape.id.parse("husleje"))?.archived).toBe(
      false,
    );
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

    const result = await syncWithSheet(collections, fake.client, []);

    expect(result.skippedRows).toEqual([
      {
        tab: categoriesTable.title,
        row: 3,
        reason: "duplicate-key",
        cells: [{ column: "id", value: "husleje" }],
      },
    ]);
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

    const result = await syncWithSheet(collections, fake.client, []);

    expect(fake.rows(categoriesTable.title)).toHaveLength(2);
    expect(result.skippedRows).toEqual([
      {
        tab: categoriesTable.title,
        row: 2,
        reason: "unreadable",
        cells: [{ column: "type", value: "not-a-type" }],
      },
    ]);
  });

  test("a sheet row that stops parsing keeps its cached copy", async () => {
    const { fake, collections } = await syncedSetup();
    const rows = sheetRows(fake, categoriesTable.title);
    rows[1] = ["husleje", "Husleje", "Hjemshusleje", "fixed", "1m", "lots", 0, 0, 0];

    const result = await syncWithSheet(collections, fake.client, []);

    expect(result.skippedRows).toEqual([
      {
        tab: categoriesTable.title,
        row: 2,
        reason: "unreadable",
        cells: [{ column: "budgets.martin" }],
      },
    ]);
    expect(
      collections.categories.get(CategorySchema.shape.id.parse("husleje"))?.budgets.martin,
    ).toBe(5000);
  });

  test("a derived budget left stale by a hand edit to its inputs is recomputed in the sheet and the cache", async () => {
    const { fake, collections } = setup({
      tabs: {
        [categoriesTable.title]: [
          categoriesTable.headers,
          ["car", "Car", "Transport", "variable", "1m", 100, 100, "", 0, "", "", 0.5],
        ],
        [inputsTable.title]: [inputsTable.headers, ["price", "Price", 3000, "kr/year", ""]],
        [budgetLinesTable.title]: [
          budgetLinesTable.headers,
          ["insurance", "car", "Insurance", 0, JSON.stringify({ kind: "input", inputId: "price" })],
        ],
      },
    });

    await syncWithSheet(collections, fake.client, []);

    expect(sheetRows(fake, categoriesTable.title)[1]?.slice(5, 7)).toEqual([125, 125]);
    expect(collections.categories.get(CategorySchema.shape.id.parse("car"))?.budgets).toEqual({
      martin: 125,
      vibeke: 125,
    });
  });
});

describe("createSheetSync", () => {
  test.each([
    { failure: new SignedOutError(), status: { kind: "signed-out" } },
    {
      failure: new SheetsApiError(403, "The caller does not have permission"),
      status: { kind: "no-access", message: "The caller does not have permission" },
    },
    {
      failure: new SheetsApiError(404, "Requested entity was not found."),
      status: { kind: "no-access", message: "Requested entity was not found." },
    },
  ])("a sync failing with $failure.message reports $status.kind", async ({ failure, status }) => {
    const { fake, collections } = setup();
    const connection = createSheetConnection({
      ...fake.client,
      listTabs: () => Promise.reject(failure),
    });
    const sync = createSheetSync({
      spreadsheetId: SpreadsheetIdSchema.parse("sheet"),
      collections,
      connection,
      account: { signIn: () => Promise.resolve(), signOut: () => Promise.resolve() },
      ledgerTabs: memoryLedgerTabs([]),
    });

    await sync.syncNow();

    expect(sync.getStatus()).toEqual(status);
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

  test("moving several categories to another group is one read and one write", async () => {
    const { fake, collections } = await syncedSetup();
    const callsBefore = fake.control.calls;

    await collections.categories
      .update([...collections.categories.keys()], (drafts) => {
        drafts.forEach((draft) => {
          draft.parent = CategorySchema.shape.parent.parse("Hjem");
        });
      })
      .when("settled");

    expect(fake.control.calls - callsBefore).toBe(2);
    expect(
      sheetRows(fake, categoriesTable.title)
        .slice(1)
        .map((cells) => cells[2]),
    ).toEqual(["Hjem", "Hjem"]);
  });

  test("inserts append rows and deletes remove them", async () => {
    const { fake, collections } = await syncedSetup();
    const account = AccountSchema.parse({
      id: "Lønkonto",
      name: "Lønkonto",
      owner: "martin",
      kind: "liquid",
      balance: 0,
    });

    await collections.accounts.insert(account).when("settled");
    expect(fake.rows(accountsTable.title)).toEqual([
      accountsTable.headers,
      accountsTable.toCells(account),
    ]);

    await collections.accounts.delete(account.id).when("settled");
    expect(fake.rows(accountsTable.title)).toEqual([accountsTable.headers]);
  });
});

const LEDGER_TABS = [
  { title: SheetTitleSchema.parse("Ledger"), owner: "martin" },
  { title: SheetTitleSchema.parse("vledger"), owner: "vibeke" },
] as const satisfies readonly LedgerTab[];
const TZATZIKI = [
  "Fælleskonto",
  "22/08/2025",
  "Tzatziki Aps",
  -180,
  "Restaurant/eat out",
  "",
  "",
  "note",
  -90,
];
const BOG = ["Lønkonto", "01/09/2025", "Bog", -200, "", "", "", "", ""];
const LØN = ["Lønkonto V", "01/09/2025", "Løn", 20_000, "Mystery", "", "", "", ""];

function memoryLedgerTabs(initial: readonly LedgerTab[]) {
  let tabs = initial;
  return {
    read: () => tabs,
    write: (next: readonly LedgerTab[]) => {
      tabs = next;
    },
  };
}

async function ledgerSetup() {
  const context = setup({
    tabs: {
      [MONTHLY_TAB_TITLE]: [...MONTHLY_ROWS, ["Restaurant/eat out", "", "", " kr 800 ", " Mad"]],
      Ledger: [LEDGER_HEADERS, TZATZIKI, BOG],
      vledger: [LEDGER_HEADERS, LØN, TZATZIKI],
    },
  });
  const result = await syncWithSheet(context.collections, context.fake.client, LEDGER_TABS);
  return { ...context, result };
}

function transactionId(collections: ReturnType<typeof setup>["collections"], description: string) {
  const transaction = [...collections.transactions.values()].find(
    (candidate) => candidate.description === description,
  );
  if (transaction === undefined) {
    throw new Error(`${description} row was not synced`);
  }
  return transaction.id;
}

const tzatzikiId = (collections: ReturnType<typeof setup>["collections"]) =>
  transactionId(collections, "Tzatziki Aps");

const HEADERS_WITHOUT_NOTE = LEDGER_HEADERS.map((header) =>
  header === "Note" ? "Comment" : header,
);

const dagligvarerId = CategorySchema.shape.id.parse("dagligvarer");

describe("ledger tabs", () => {
  test("transactions come from the ledger tabs, and the old transactions tab is not created", async () => {
    const { fake, collections, result } = await ledgerSetup();

    expect(fake.rows("App: Transactions")).toBeUndefined();
    expect(collections.transactions.size).toBe(3);
    expect(collections.transactions.get(tzatzikiId(collections))).toEqual(
      expect.objectContaining({ amount: 180, shares: { martin: 90, vibeke: 90 } }),
    );
    expect(result.unknownCategories).toEqual([{ name: expect.any(String), rows: 1 }]);
  });

  test("accounts are added for new Konto values, owned by whoever's ledgers use them", async () => {
    const { fake, collections } = await ledgerSetup();

    expect(
      sheetRows(fake, accountsTable.title)
        .slice(1)
        .map((cells) => [cells[0], cells[2]]),
    ).toEqual([
      ["Fælleskonto", "joint"],
      ["Lønkonto", "martin"],
      ["Lønkonto V", "vibeke"],
    ]);
    expect(collections.accounts.size).toBe(3);

    await syncWithSheet(collections, fake.client, LEDGER_TABS);
    expect(sheetRows(fake, accountsTable.title)).toHaveLength(4);
  });

  test("recategorizing writes only the Category cell of each ledger row", async () => {
    const { fake, collections } = await ledgerSetup();
    const untouchedRow = structuredClone(sheetRows(fake, "Ledger")[2]);

    await collections.transactions
      .update(tzatzikiId(collections), (draft) => {
        draft.categoryId = dagligvarerId;
      })
      .when("settled");

    expect(sheetRows(fake, "Ledger")[1]).toEqual(TZATZIKI.with(4, "Dagligvarer"));
    expect(sheetRows(fake, "Ledger")[2]).toEqual(untouchedRow);
    expect(sheetRows(fake, "vledger")[2]).toEqual(TZATZIKI.with(4, "Dagligvarer"));
  });

  test("recategorizing several transactions is one read and one write", async () => {
    const { fake, collections } = await ledgerSetup();
    const callsBefore = fake.control.calls;

    await collections.transactions
      .update([...collections.transactions.keys()], (drafts) => {
        drafts.forEach((draft) => {
          draft.categoryId = dagligvarerId;
        });
      })
      .when("settled");

    expect(fake.control.calls - callsBefore).toBe(2);
    expect(sheetRows(fake, "Ledger").map((cells) => cells[4])).toEqual([
      "Category",
      "Dagligvarer",
      "Dagligvarer",
    ]);
    expect(sheetRows(fake, "vledger").map((cells) => cells[4])).toEqual([
      "Category",
      "Dagligvarer",
      "Dagligvarer",
    ]);
  });

  test("renaming a category rewrites its name in every ledger row that uses it", async () => {
    const { fake, collections } = await ledgerSetup();
    const restaurantId = CategorySchema.shape.id.parse("restaurant/eat-out");

    await collections.categories
      .update(restaurantId, (draft) => {
        draft.name = CategorySchema.shape.name.parse("Restaurant");
      })
      .when("settled");

    expect(sheetRows(fake, "Ledger")[1]).toEqual(TZATZIKI.with(4, "Restaurant"));
    expect(sheetRows(fake, "vledger")[2]).toEqual(TZATZIKI.with(4, "Restaurant"));
    expect(sheetRows(fake, categoriesTable.title)[3]?.[1]).toBe("Restaurant");
    const resynced = await syncWithSheet(collections, fake.client, LEDGER_TABS);
    expect(collections.transactions.get(tzatzikiId(collections))?.categoryId).toBe(restaurantId);
    expect(resynced.unknownCategories).toHaveLength(1);
  });

  test("uncategorizing blanks the Category cell", async () => {
    const { fake, collections } = await ledgerSetup();

    await collections.transactions
      .update(tzatzikiId(collections), (draft) => {
        draft.categoryId = null;
      })
      .when("settled");

    expect(sheetRows(fake, "Ledger")[1]?.[4]).toBe("");
  });

  test("notes are read from and written to the Note cell of each ledger row", async () => {
    const { fake, collections } = await ledgerSetup();
    const id = tzatzikiId(collections);
    expect(collections.transactions.get(id)?.note).toBe("note");

    await collections.transactions
      .update(id, (draft) => {
        draft.note = TransactionNoteSchema.parse("Birthday");
      })
      .when("settled");
    expect(sheetRows(fake, "Ledger")[1]).toEqual(TZATZIKI.with(7, "Birthday"));
    expect(sheetRows(fake, "vledger")[2]).toEqual(TZATZIKI.with(7, "Birthday"));

    await collections.transactions
      .update(id, (draft) => {
        draft.note = NO_NOTE;
      })
      .when("settled");
    expect(sheetRows(fake, "Ledger")[1]).toEqual(TZATZIKI.with(7, ""));
  });

  test("a note on a ledger tab without a Note column rolls back and writes nothing", async () => {
    const { fake, collections, onWriteError } = setup({
      tabs: {
        [MONTHLY_TAB_TITLE]: MONTHLY_ROWS,
        Ledger: [HEADERS_WITHOUT_NOTE, BOG],
      },
    });
    await syncWithSheet(collections, fake.client, [LEDGER_TABS[0]]);
    const id = transactionId(collections, "Bog");

    const update = collections.transactions.update(id, (draft) => {
      draft.note = TransactionNoteSchema.parse("Birthday");
    });

    await expect(update.when("settled")).rejects.toThrow("no Note column");
    expect(collections.transactions.get(id)?.note).toBe("");
    expect(sheetRows(fake, "Ledger")[1]).toEqual(BOG);
    expect(onWriteError).toHaveBeenCalledOnce();
  });

  test("a row that moved in the sheet since the last sync rolls back and writes nothing", async () => {
    const { fake, collections, onWriteError } = await ledgerSetup();
    const id = tzatzikiId(collections);
    sheetRows(fake, "vledger").splice(1, 0, ["Lønkonto V", "02/09/2025", "Kaffe", -40]);

    const transaction = collections.transactions.update(id, (draft) => {
      draft.categoryId = dagligvarerId;
    });

    await expect(transaction.when("settled")).rejects.toThrow(SheetChangedError);
    expect(collections.transactions.get(id)?.categoryId).toBe("restaurant/eat-out");
    expect(sheetRows(fake, "Ledger")[1]).toEqual(TZATZIKI);
    expect(sheetRows(fake, "vledger")[3]).toEqual(TZATZIKI);
    expect(onWriteError).toHaveBeenCalledWith(expect.any(SheetChangedError));
  });

  test("picking ledger tabs saves the choice, syncs their rows and offers only non-app tabs", async () => {
    const { fake, collections } = setup({
      tabs: { [MONTHLY_TAB_TITLE]: MONTHLY_ROWS, Ledger: [LEDGER_HEADERS, BOG] },
    });
    const ledgerTabs = memoryLedgerTabs([]);
    const sync = createSheetSync({
      spreadsheetId: SpreadsheetIdSchema.parse("sheet"),
      collections,
      connection: createSheetConnection(fake.client),
      account: { signIn: () => Promise.resolve(), signOut: () => Promise.resolve() },
      ledgerTabs,
    });
    await sync.syncNow();
    expect(collections.transactions.size).toBe(0);

    expect(await sync.listCandidateTabs()).toEqual(["Ledger"]);
    await sync.setLedgerTabs([LEDGER_TABS[0]]);

    expect(ledgerTabs.read()).toEqual([LEDGER_TABS[0]]);
    expect(collections.transactions.size).toBe(1);
    expect(sync.getStatus()).toEqual({
      kind: "synced",
      issues: { skippedRows: [], unknownCategories: [] },
    });
  });
});
