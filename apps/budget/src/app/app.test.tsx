import { render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryHistory } from "@tanstack/react-router";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import {
  AccountSchema,
  CategorySchema,
  TransactionSchema,
  createBudgetCollections,
  createSheetConnection,
  createLedgerTabsStore,
  createSheetSync,
  seedSampleDataIfEmpty,
} from "../entities/budget/index.ts";
import {
  SheetsApiError,
  SpreadsheetIdSchema,
  createFakeSheetsClient,
} from "../shared/api/index.ts";
import { App } from "./app.tsx";
import "./routes/budget.lazy.tsx";
import "./routes/inbox.lazy.tsx";
import "./routes/transactions.lazy.tsx";

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
  };
}

function historyAt(path: string) {
  return createMemoryHistory({ initialEntries: [path] });
}

const sample = {
  categories: [
    {
      id: "groceries",
      name: "Dagligvarer",
      parent: "Mad",
      type: "variable",
      budgets: { martin: 2900, vibeke: 0 },
    },
    {
      id: "salary",
      name: "Løn",
      parent: "Indtægter",
      type: "income",
      budgets: { martin: 30000, vibeke: 0 },
    },
  ].map((category, sheetOrder) => CategorySchema.parse({ ...category, horizon: "1m", sheetOrder })),
  accounts: [
    AccountSchema.parse({
      id: "faelles",
      name: "Fælles",
      owner: "martin",
      kind: "liquid",
      balance: 0,
    }),
  ],
  transactions: [
    TransactionSchema.parse({
      id: "t1",
      date: "2026-12-01",
      description: "Netto",
      amount: 3100,
      categoryId: "groceries",
      accountId: "faelles",
      counterpartAccountId: null,
      shares: { martin: 3100 },
    }),
  ],
};

test("the root path opens the budget view", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  const history = historyAt("/");
  render(<App collections={collections} history={history} />);

  await waitFor(() => {
    expect(history.location.pathname).toBe("/budget");
  });
});

test("clicking a description in a category's transactions searches the Transactions view for it", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  const history = historyAt("/budget");
  render(<App collections={collections} history={history} />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Dagligvarer" }));
  await user.click(await screen.findByRole("button", { name: "Netto" }));

  expect(await screen.findByRole("searchbox", { name: "Search transactions" })).toHaveProperty(
    "value",
    "Netto",
  );
  expect(history.location.pathname).toBe("/transactions");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("clicking a date in a category's transactions shows Transactions for that day", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  const history = historyAt("/budget?category=groceries");
  render(<App collections={collections} history={history} />);
  const user = userEvent.setup();

  const dialog = await screen.findByRole("dialog", { name: "Dagligvarer" });
  await user.click(within(dialog).getByTitle(/^Show all transactions on/u));

  await waitFor(() => {
    expect(history.location.pathname).toBe("/transactions");
  });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(history.location.search).toContain("2026-12-01");
  await user.click(screen.getByRole("button", { name: /^Clear filter: on/iu }));
  await waitFor(() => {
    expect(history.location.search).not.toContain("2026-12-01");
  });
});

test("clicking a description in To categorize filters To categorize to it", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, {
    ...sample,
    transactions: [
      ...sample.transactions,
      ...["Wolt", "Rema"].map((description) =>
        TransactionSchema.parse({
          id: description,
          date: "2026-12-02",
          description,
          amount: 100,
          categoryId: null,
          accountId: "faelles",
          counterpartAccountId: null,
          shares: { martin: 100 },
        }),
      ),
    ],
  });
  const history = historyAt("/inbox");
  render(<App collections={collections} history={history} />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Wolt" }));

  await waitFor(() => {
    expect(screen.queryByRole("button", { name: "Rema" })).toBeNull();
  });
  expect(history.location.pathname).toBe("/inbox");
  expect(screen.getByRole("searchbox", { name: "Search transactions" })).toHaveProperty(
    "value",
    "Wolt",
  );
});

test("sheet data measures actuals against the real date, not the sample date", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 5, 15));
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  const connection = createSheetConnection(createFakeSheetsClient().client);
  const sync = createSheetSync({
    spreadsheetId: SpreadsheetIdSchema.parse("sheet"),
    collections,
    connection,
    account: { signIn: () => Promise.resolve(), signOut: () => Promise.resolve() },
    ledgerTabs: createLedgerTabsStore(memoryStorage(), "ledger-tabs"),
  });
  render(<App collections={collections} sync={sync} history={historyAt("/budget")} />);

  const groceriesRow = (await screen.findByText("Dagligvarer")).closest("tr");

  expect(groceriesRow?.textContent).not.toContain("kr 3.100");
  vi.useRealTimers();
});

test("the open category lives in the URL, so a deep link opens it and Back undoes j", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  const history = historyAt("/budget?category=salary");
  render(<App collections={collections} history={history} />);
  const user = userEvent.setup();

  const dialog = await screen.findByRole("dialog", { name: "Løn" });
  await user.click(within(dialog).getByRole("heading", { name: "Løn" }));
  await user.keyboard("j");
  await screen.findByRole("dialog", { name: "Dagligvarer" });
  expect(history.location.search).toContain("groceries");

  history.back();
  expect(await screen.findByRole("dialog", { name: "Løn" })).toBeDefined();
});

test("the chart's account filter lives in the URL, so Back undoes it", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  const history = historyAt("/budget?category=groceries");
  render(<App collections={collections} history={history} />);
  const user = userEvent.setup();

  const dialog = await screen.findByRole("dialog", { name: "Dagligvarer" });
  const legendButton = () => within(dialog).getByRole("button", { name: /^Fælles/u });
  await user.click(legendButton());
  await waitFor(() => {
    expect(legendButton().getAttribute("aria-pressed")).toBe("true");
  });
  expect(history.location.search).toContain("faelles");

  history.back();
  await waitFor(() => {
    expect(legendButton().getAttribute("aria-pressed")).toBe("false");
  });
});

test("a sheet the signed-in account can't open opens Settings with a way to switch account", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  const connection = createSheetConnection({
    ...createFakeSheetsClient().client,
    listTabs: () => Promise.reject(new SheetsApiError(403, "The caller does not have permission")),
  });
  const sync = createSheetSync({
    spreadsheetId: SpreadsheetIdSchema.parse("sheet"),
    collections,
    connection,
    account: { signIn: () => Promise.resolve(), signOut: () => Promise.resolve() },
    ledgerTabs: createLedgerTabsStore(memoryStorage(), "ledger-tabs"),
  });
  render(<App collections={collections} sync={sync} history={historyAt("/budget")} />);
  await screen.findByRole("button", { name: /Sync now/u });

  await sync.syncNow();

  const settings = await screen.findByRole("dialog", { name: "Settings" });
  expect(within(settings).getByRole("button", { name: /Switch Google account/u })).toBeDefined();
});

test("a synced sheet with no ledger tabs prompts for them, guessing owners from tab names", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  const connection = createSheetConnection(
    createFakeSheetsClient({ Ledger: [], vledger: [], sledger: [], Notes: [] }).client,
  );
  const sync = createSheetSync({
    spreadsheetId: SpreadsheetIdSchema.parse("sheet"),
    collections,
    connection,
    account: { signIn: () => Promise.resolve(), signOut: () => Promise.resolve() },
    ledgerTabs: createLedgerTabsStore(memoryStorage(), "ledger-tabs"),
  });
  render(<App collections={collections} sync={sync} history={historyAt("/budget")} />);
  await screen.findByRole("button", { name: /Sync now/u });

  await sync.syncNow();

  const dialog = await screen.findByRole("dialog", { name: "Ledger tabs" });
  const choice = async (title: string) =>
    (
      await within(dialog).findByRole<HTMLInputElement>("combobox", {
        name: `Whose ledger is ${title}`,
      })
    ).value;
  expect(await choice("Ledger")).toBe("Martin’s ledger");
  expect(await choice("vledger")).toBe("Vibeke’s ledger");
  expect(await choice("sledger")).toBe("Joint ledger");
  expect(await choice("Notes")).toBe("Not a ledger");
});
