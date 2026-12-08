import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionToastProvider } from "@web-monorepo/ui-lib";
import { useState } from "react";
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
import type { TransactionView } from "../../../features/transaction-table/index.ts";
import { TransactionsPage } from "./transactions-page.tsx";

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
    { id: "t2", date: "2026-12-05", description: "Wolt", categoryId: "takeaway", accountId: "lon" },
    { id: "t3", date: "2026-12-04", description: "Matas", categoryId: null, accountId: "vlon" },
  ].map((transaction) =>
    TransactionSchema.parse({
      ...transaction,
      amount: 100,
      counterpartAccountId: null,
      shares: { [OWNER_OF_ACCOUNT.get(transaction.accountId) ?? "joint"]: 100 },
    }),
  ),
};

function TransactionsPageWithView() {
  const [view, setView] = useState<TransactionView>({});
  return <TransactionsPage scope="martin" view={view} onViewChange={setView} />;
}

async function renderTransactionsPage() {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  render(
    <BudgetCollectionsProvider value={collections}>
      <ActionToastProvider>
        <TransactionsPageWithView />
      </ActionToastProvider>
    </BudgetCollectionsProvider>,
  );
  return {
    user: userEvent.setup(),
    nettoCategory: await screen.findByRole("combobox", { name: "Category for Netto" }),
  };
}

test("lists only transactions on accounts in the selected scope", async () => {
  await renderTransactionsPage();

  expect(screen.getByText("Wolt")).toBeDefined();
  expect(screen.queryByText("Matas")).toBeNull();
});

test("recategorizing a row shows an undo toast, and Undo restores the old category", async () => {
  const { user, nettoCategory } = await renderTransactionsPage();

  await user.type(nettoCategory, "daglig{Enter}");
  expect(nettoCategory).toHaveProperty("value", "Dagligvarer");
  await screen.findByText("1 row moved to Dagligvarer");

  await user.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => {
    expect(nettoCategory).toHaveProperty("value", "Uncategorized");
  });
  expect(await screen.findByText("Undone")).toBeDefined();
});

test("pressing Z undoes the last recategorization", async () => {
  const { user, nettoCategory } = await renderTransactionsPage();

  await user.type(nettoCategory, "take{Enter}");
  await screen.findByText("1 row moved to Take-away");
  nettoCategory.blur();

  await user.keyboard("z");
  await waitFor(() => {
    expect(nettoCategory).toHaveProperty("value", "Uncategorized");
  });
});

test("moves every selected row to the category picked with M", async () => {
  const { user, nettoCategory } = await renderTransactionsPage();

  await user.click(screen.getByRole("checkbox", { name: "Select all matching transactions" }));
  await user.keyboard("M");
  await user.keyboard("daglig{Enter}");

  await screen.findByText("2 rows moved to Dagligvarer");
  expect(nettoCategory).toHaveProperty("value", "Dagligvarer");
  expect(screen.getByRole("combobox", { name: "Category for Wolt" })).toHaveProperty(
    "value",
    "Dagligvarer",
  );
  expect(screen.getByText("0 selected · Move to")).toBeDefined();
});

test("a column filter hides rows, and bulk move skips selected rows it hid", async () => {
  const { user } = await renderTransactionsPage();

  await user.click(screen.getByRole("checkbox", { name: "Select all matching transactions" }));
  await user.click(screen.getByRole("button", { name: "Filter by category" }));
  await user.click(await screen.findByRole("checkbox", { name: /Uncategorized/u }));
  await user.keyboard("{Escape}");

  expect(screen.queryByRole("combobox", { name: "Category for Wolt" })).toBeNull();
  expect(screen.getByText("1 of 2 transactions")).toBeDefined();

  await user.keyboard("M");
  await user.keyboard("daglig{Enter}");
  await screen.findByText("1 row moved to Dagligvarer");
});
