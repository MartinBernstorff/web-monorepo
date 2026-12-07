import { render, screen } from "@testing-library/react";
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

const sample = {
  categories: [
    {
      id: "groceries",
      name: "Dagligvarer",
      parent: "Mad",
      type: "variable",
      budgets: { martin: 2900, vibeke: 0, joint: 0 },
    },
    {
      id: "salary",
      name: "Løn",
      parent: "Indtægter",
      type: "income",
      budgets: { martin: 30000, vibeke: 0, joint: 0 },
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
      <App collections={collections} initialView="dashboard" />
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
  render(<App collections={collections} sync={sync} initialView="budget" />);

  const groceriesRow = (await screen.findByText("Dagligvarer")).closest("tr");

  expect(groceriesRow?.textContent).not.toContain("kr 3.100");
  vi.useRealTimers();
});
