import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";

import {
  AccountSchema,
  CategorySchema,
  IsoDateSchema,
  TodayProvider,
  TransactionSchema,
  createBudgetCollections,
  seedSampleDataIfEmpty,
} from "../entities/budget/index.ts";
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
      budgets: { martin: 0, vibeke: 0, joint: 2900 },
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
