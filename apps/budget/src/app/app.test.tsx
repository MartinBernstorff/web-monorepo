import { render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryHistory } from "@tanstack/react-router";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import {
  AccountSchema,
  CategorySchema,
  IsoDateSchema,
  TodayProvider,
  TransactionSchema,
  createBudgetCollections,
  createSheetConnection,
  createLedgerTabsStore,
  createSheetSync,
  seedSampleDataIfEmpty,
} from "../entities/budget/index.ts";
import { createFakeSheetsClient } from "../shared/api/index.ts";
import { App } from "./app.tsx";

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

test("clicking a monthly plan row opens the budget view filtered to that type", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  render(
    <TodayProvider value={IsoDateSchema.parse("2026-12-07")}>
      <App collections={collections} history={historyAt("/")} />
    </TodayProvider>,
  );
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Variable consumption" }));

  expect(await screen.findByRole("heading", { name: "Budget" })).toBeDefined();
  expect(
    screen.getByRole("button", { name: "Clear filter: Variable consumption only" }),
  ).toBeDefined();
  expect(screen.getByText("Dagligvarer")).toBeDefined();
  expect(screen.queryByText("Løn")).toBeNull();
});

test("clicking a description in a category's transactions searches the Transactions view for it", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  render(<App collections={collections} history={historyAt("/budget")} />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Dagligvarer" }));
  await user.click(await screen.findByRole("button", { name: "Netto" }));

  expect(await screen.findByRole("heading", { name: "Transactions" })).toBeDefined();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("searchbox", { name: "Search transactions" })).toHaveProperty(
    "value",
    "Netto",
  );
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

  expect(await screen.findByRole("heading", { name: "Transactions" })).toBeDefined();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(history.location.search).toContain("2026-12-01");
  await user.click(screen.getByRole("button", { name: /^Clear filter: on/u }));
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

  expect(await screen.findByRole("heading", { name: "To categorize" })).toBeDefined();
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
    collections,
    connection,
    signIn: () => Promise.resolve(),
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
