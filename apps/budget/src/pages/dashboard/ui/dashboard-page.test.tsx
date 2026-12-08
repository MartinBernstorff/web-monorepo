import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionToastProvider } from "@web-monorepo/ui-lib";
import { expect, test } from "vitest";

import {
  AccountSchema,
  BudgetCollectionsProvider,
  IsoDateSchema,
  TodayProvider,
  createBudgetCollections,
  seedSampleDataIfEmpty,
} from "../../../entities/budget/index.ts";
import { DashboardPage } from "./dashboard-page.tsx";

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
  categories: [],
  accounts: [
    { id: "lon", name: "Lønkonto", owner: "martin", kind: "liquid", balance: 40_000 },
    { id: "faelles", name: "Fælleskonto", owner: "joint", kind: "liquid", balance: 20_000 },
  ].map((account) => AccountSchema.parse(account)),
  transactions: [],
};

test("reassigning an account's owner moves its balance into or out of the scope's totals", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  render(
    <BudgetCollectionsProvider value={collections}>
      <TodayProvider value={IsoDateSchema.parse("2026-12-07")}>
        <ActionToastProvider>
          <DashboardPage
            scope="martin"
            detailCategoryId={undefined}
            onDetailCategoryChange={() => {}}
            onShowBudget={() => {}}
            onShowInbox={() => {}}
            onShowTransactions={() => {}}
          />
        </ActionToastProvider>
      </TodayProvider>
    </BudgetCollectionsProvider>,
  );
  const user = userEvent.setup();
  const accountsCard = await screen.findByRole("region", { name: "Accounts" });
  const netWorthRow = () => within(accountsCard).getByText("Net worth").closest("tr");

  expect(netWorthRow()?.textContent).toContain("kr 50.000");

  await user.type(
    within(accountsCard).getByRole("combobox", { name: "Owner of Fælleskonto" }),
    "mar{Enter}",
  );

  await screen.findByText("Fælleskonto is now owned by Martin");
  expect(netWorthRow()?.textContent).toContain("kr 60.000");
});
