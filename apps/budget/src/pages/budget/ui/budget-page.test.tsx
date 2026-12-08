import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionToastProvider } from "@web-monorepo/ui-lib";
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
    {
      id: "groceries",
      name: "Dagligvarer",
      parent: "Mad",
      type: "variable",
      budgets: { martin: 2900, vibeke: 0 },
    },
    {
      id: "takeaway",
      name: "Take-away",
      parent: "Mad",
      type: "variable",
      budgets: { martin: 500, vibeke: 0 },
    },
    {
      id: "salary",
      name: "Løn",
      parent: "Indtægter",
      type: "income",
      budgets: { martin: 30000, vibeke: 0 },
    },
    {
      id: "gifts",
      name: "Gaver",
      parent: "Andet",
      type: "variable",
      budgets: { martin: 0, vibeke: 0 },
    },
  ].map((category, sheetOrder) => CategorySchema.parse({ ...category, horizon: "1m", sheetOrder })),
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
    TransactionSchema.parse({
      id: "t1",
      date: "2026-12-01",
      description: "Netto",
      amount: 3100,
      categoryId: "groceries",
      accountId: "faelles",
      counterpartAccountId: null,
      shares: { joint: 3100 },
    }),
  ],
};

async function renderBudgetPage() {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  render(
    <BudgetCollectionsProvider value={collections}>
      <TodayProvider value={IsoDateSchema.parse("2026-12-07")}>
        <ActionToastProvider>
          <BudgetPage
            scope="all"
            typeFilter={undefined}
            onTypeFilterChange={() => {}}
            detailCategoryId={undefined}
            onDetailCategoryChange={() => {}}
            onShowTransactions={() => {}}
            detailTableView={{}}
            onDetailTableViewChange={() => {}}
          />
        </ActionToastProvider>
      </TodayProvider>
    </BudgetCollectionsProvider>,
  );
  return {
    user: userEvent.setup(),
    groceriesBudget: await screen.findByRole("textbox", { name: "Martin budget for Dagligvarer" }),
    summary: screen.getByRole("region", { name: "Budgeted month" }),
  };
}

test("shows the horizon actual against the budget, and the budgeted cashflow", async () => {
  const { summary } = await renderBudgetPage();
  const groceriesRow = screen.getByText("Dagligvarer").closest("tr");

  expect(groceriesRow?.textContent).toContain("kr 3.100");
  expect(groceriesRow?.textContent).toContain("+kr 200");
  expect(within(summary).getByText("+kr 26.600")).toBeDefined();
});

test("editing a budget updates the totals, and Undo restores the old budget", async () => {
  const { user, groceriesBudget, summary } = await renderBudgetPage();

  await user.click(groceriesBudget);
  await user.keyboard("3.500{Enter}");
  await screen.findByText("Dagligvarer · Martin budget kr 2.900 → kr 3.500");
  expect(groceriesBudget).toHaveProperty("value", "3.500");
  expect(within(summary).getByText("+kr 26.000")).toBeDefined();

  await user.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => {
    expect(groceriesBudget).toHaveProperty("value", "2.900");
  });
  expect(within(summary).getByText("+kr 26.600")).toBeDefined();
});

test("variance filters split overspent and behind-on-income rows from underspent ones", async () => {
  const { user } = await renderBudgetPage();

  await user.click(screen.getByRole("button", { name: "Over / behind" }));
  expect(screen.getByText("Dagligvarer")).toBeDefined();
  expect(screen.getByText("Løn")).toBeDefined();
  expect(screen.queryByText("Take-away")).toBeNull();

  await user.click(screen.getByRole("button", { name: "Under / ahead" }));
  expect(screen.queryByText("Dagligvarer")).toBeNull();
  expect(screen.queryByText("Løn")).toBeNull();
  expect(screen.getByText("Take-away")).toBeDefined();
});

test("unbudgeted categories without spending are hidden by variance but listed in sheet order", async () => {
  const { user } = await renderBudgetPage();
  expect(screen.queryByText("Gaver")).toBeNull();

  await user.click(screen.getByRole("button", { name: "Sheet order" }));

  expect(screen.getByRole("textbox", { name: "Martin budget for Gaver" })).toBeDefined();
});
