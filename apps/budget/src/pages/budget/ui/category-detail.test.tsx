import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionToastProvider } from "@web-monorepo/ui-lib";
import { useState } from "react";
import { expect, test } from "vitest";

import {
  AccountSchema,
  BudgetCollectionsProvider,
  CategorySchema,
  IsoDateSchema,
  TodayProvider,
  TransactionSchema,
  createBudgetCollections,
  seedSampleDataIfEmpty,
} from "../../../entities/budget/index.ts";
import type { CategoryId } from "../../../entities/budget/index.ts";
import { BudgetPage } from "./budget-page.tsx";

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
    { id: "groceries", name: "Dagligvarer", budgets: { martin: 2900, vibeke: 0 } },
    { id: "takeaway", name: "Take-away", budgets: { martin: 500, vibeke: 0 } },
  ].map((category, sheetOrder) =>
    CategorySchema.parse({
      ...category,
      parent: "Mad",
      type: "variable",
      horizon: "1m",
      sheetOrder,
    }),
  ),
  accounts: [
    AccountSchema.parse({
      id: "faelles",
      name: "Fælles",
      owner: "joint",
      kind: "liquid",
      balance: 0,
    }),
  ],
  transactions: [
    { id: "t1", date: "2026-12-01", description: "Netto", amount: 1000 },
    { id: "t2", date: "2026-11-20", description: "Wolt", amount: 400 },
    { id: "t3", date: "2026-11-15", description: "Rema", amount: 600 },
  ].map((transaction) =>
    TransactionSchema.parse({
      ...transaction,
      categoryId: "groceries",
      accountId: "faelles",
      counterpartAccountId: null,
      shares: { joint: transaction.amount },
    }),
  ),
};

function BudgetPageWithDetailState() {
  const [detailCategoryId, setDetailCategoryId] = useState<CategoryId>();
  return (
    <BudgetPage
      scope="all"
      typeFilter={undefined}
      onTypeFilterChange={() => {}}
      detailCategoryId={detailCategoryId}
      onDetailCategoryChange={setDetailCategoryId}
      onShowTransactions={() => {}}
      detailTableView={{}}
      onDetailTableViewChange={() => {}}
    />
  );
}

async function openGroceriesDetail() {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  render(
    <BudgetCollectionsProvider value={collections}>
      <TodayProvider value={IsoDateSchema.parse("2026-12-07")}>
        <ActionToastProvider>
          <BudgetPageWithDetailState />
        </ActionToastProvider>
      </TodayProvider>
    </BudgetCollectionsProvider>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Dagligvarer" }));
  return { user, dialog: await screen.findByRole("dialog", { name: "Dagligvarer" }) };
}

test("bulk-moving selected rows out of a category updates its actual, and Undo moves them back", async () => {
  const { user, dialog } = await openGroceriesDetail();
  const inHorizon = within(within(dialog).getByRole("region", { name: "Transactions" })).getByRole(
    "table",
  );
  const totalRow = () => within(dialog).getByText("Total").closest("tr");
  expect(within(inHorizon).getAllByRole("row")).toHaveLength(4);
  expect(totalRow()?.textContent).toContain("kr 2.000");

  await user.click(within(dialog).getByRole("checkbox", { name: /^Select Wolt/u }));
  await user.click(within(dialog).getByRole("checkbox", { name: /^Select Rema/u }));
  const moveTo = within(dialog).getByRole("combobox", { name: /2 selected · Move to/u });
  await user.type(moveTo, "take{Enter}");

  await screen.findByText("2 rows moved to Take-away");
  expect(within(inHorizon).getAllByRole("row")).toHaveLength(2);
  expect(totalRow()?.textContent).toContain("kr 1.000");

  await user.click(within(dialog).getByRole("heading", { name: "Dagligvarer" }));
  await user.keyboard("z");
  await waitFor(() => {
    expect(within(inHorizon).getAllByRole("row")).toHaveLength(4);
  });
  expect(totalRow()?.textContent).toContain("kr 2.000");
});

test("page hotkeys pause while the dialog is open; Escape in a budget field only discards the edit", async () => {
  const { user, dialog } = await openGroceriesDetail();
  const budget = within(dialog).getByRole("textbox", { name: "Martin budget for Dagligvarer" });

  await user.click(budget);
  await user.keyboard("9{Escape}");
  expect(screen.getByRole("dialog", { name: "Dagligvarer" })).toBeDefined();
  expect(budget).toHaveProperty("value", "2.900");

  await user.click(within(dialog).getByRole("heading", { name: "Dagligvarer" }));
  await user.keyboard("c");
  expect(screen.getByRole("button", { name: /Collapse all/u, hidden: true })).toBeDefined();

  await user.keyboard("{Escape}");
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

test("k and j step through the categories in the page's order", async () => {
  const { user, dialog } = await openGroceriesDetail();
  expect(within(dialog).getByRole("button", { name: "Next category" })).toHaveProperty(
    "disabled",
    true,
  );

  await user.click(within(dialog).getByRole("heading", { name: "Dagligvarer" }));
  await user.keyboard("k");
  const previous = await screen.findByRole("dialog", { name: "Take-away" });
  expect(within(previous).getByRole("button", { name: "Previous category" })).toHaveProperty(
    "disabled",
    true,
  );

  await user.keyboard("j");
  await screen.findByRole("dialog", { name: "Dagligvarer" });
});
