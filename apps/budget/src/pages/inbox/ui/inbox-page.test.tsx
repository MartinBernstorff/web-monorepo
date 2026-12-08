import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionToastProvider } from "@web-monorepo/ui-lib";
import { expect, test } from "vitest";

import {
  AccountSchema,
  BudgetCollectionsProvider,
  CategorySchema,
  TransactionSchema,
  createBudgetCollections,
  seedSampleDataIfEmpty,
} from "../../../entities/budget/index.ts";
import type { Owner } from "../../../entities/budget/index.ts";
import { InboxPage } from "./inbox-page.tsx";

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

const budgets = { martin: 0, vibeke: 0 };
const OWNER_OF_ACCOUNT = new Map<string, Owner>([
  ["lon", "martin"],
  ["vlon", "vibeke"],
]);

const sample = {
  categories: [
    { id: "groceries", name: "Dagligvarer", parent: "Mad", sheetOrder: 0 },
    { id: "takeaway", name: "Take-away", parent: "Mad", sheetOrder: 1 },
  ].map((category) =>
    CategorySchema.parse({ ...category, type: "variable", horizon: "1m", budgets }),
  ),
  accounts: [
    { id: "lon", name: "Lønkonto (Martin)", owner: "martin" },
    { id: "vlon", name: "Lønkonto (Vibeke)", owner: "vibeke" },
  ].map((account) => AccountSchema.parse({ ...account, kind: "liquid", balance: 0 })),
  transactions: [
    { id: "t1", date: "2026-12-06", description: "Netto", categoryId: null, accountId: "lon" },
    { id: "t2", date: "2026-12-05", description: "Wolt", categoryId: null, accountId: "vlon" },
    { id: "t3", date: "2026-12-04", description: "Steam", categoryId: null, accountId: "lon" },
    {
      id: "t4",
      date: "2026-11-06",
      description: "Netto",
      categoryId: "groceries",
      accountId: "lon",
    },
    { id: "t5", date: "2026-11-05", description: "Wolt", categoryId: "takeaway", accountId: "lon" },
  ].map((transaction) =>
    TransactionSchema.parse({
      ...transaction,
      amount: 100,
      counterpartAccountId: null,
      shares: { [OWNER_OF_ACCOUNT.get(transaction.accountId) ?? "joint"]: 100 },
    }),
  ),
};

async function renderInboxPage() {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  render(
    <BudgetCollectionsProvider value={collections}>
      <ActionToastProvider>
        <InboxPage initialSearch={undefined} date={undefined} onShowTransactions={() => {}} />
      </ActionToastProvider>
    </BudgetCollectionsProvider>,
  );
  await screen.findByText("Netto");
  return userEvent.setup();
}

test("accept all categorizes every row with a suggestion, and Undo puts them back", async () => {
  const user = await renderInboxPage();

  await user.click(screen.getByRole("button", { name: /Accept all 2 suggestions/u }));
  await screen.findByText("2 rows categorized");
  expect(screen.queryByText("Netto")).toBeNull();
  expect(screen.queryByText("Wolt")).toBeNull();
  expect(screen.getByText("Steam")).toBeDefined();

  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(await screen.findByText("Netto")).toBeDefined();
  expect(screen.getByText("Wolt")).toBeDefined();
  expect(screen.getByRole("combobox", { name: "Category for Netto" })).toHaveProperty(
    "value",
    "Uncategorized",
  );
});

test("pressing A accepts all suggestions", async () => {
  const user = await renderInboxPage();

  await user.keyboard("a");
  await waitFor(() => {
    expect(screen.queryByText("Netto")).toBeNull();
  });
});

test("accepting one suggestion moves only that row", async () => {
  const user = await renderInboxPage();

  await user.click(screen.getByRole("button", { name: "Accept Dagligvarer for Netto" }));
  await screen.findByText("1 row moved to Dagligvarer");
  expect(screen.queryByText("Netto")).toBeNull();
  expect(screen.getByText("Wolt")).toBeDefined();
});

test("searching narrows the rows to matching transactions", async () => {
  const user = await renderInboxPage();

  await user.type(screen.getByRole("searchbox", { name: "Search transactions" }), "netto");

  expect(screen.getByText("Netto")).toBeDefined();
  expect(screen.queryByText("Steam")).toBeNull();
  expect(screen.queryByText("Wolt")).toBeNull();
});
