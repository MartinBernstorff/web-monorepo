import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionToastProvider } from "@web-monorepo/ui-lib";
import { useState } from "react";
import { expect, test } from "vitest";

import {
  BudgetCollectionsProvider,
  CategorySchema,
  IsoDateSchema,
  TodayProvider,
  createBudgetCollections,
  seedSampleDataIfEmpty,
} from "../../../entities/budget/index.ts";
import type { CategoryId } from "../../../entities/budget/index.ts";
import { ComparePage } from "./compare-page.tsx";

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
    { id: "groceries", name: "Dagligvarer", budgets: { martin: 1000, vibeke: 1000 } },
    { id: "hair", name: "Frisør", budgets: { martin: 0, vibeke: 300 } },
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
  accounts: [],
  transactions: [],
};

function ComparePageWithDetailState() {
  const [detailCategoryId, setDetailCategoryId] = useState<CategoryId>();
  return (
    <ComparePage
      view={{ measure: "budget" }}
      onViewChange={() => {}}
      scope="all"
      detailCategoryId={detailCategoryId}
      onDetailCategoryChange={setDetailCategoryId}
      onShowTransactions={() => {}}
      detailTableView={{}}
      onDetailTableViewChange={() => {}}
      detailChartView={{}}
      onDetailChartViewChange={() => {}}
    />
  );
}

test("a category name opens its dialog, and J steps through the comparison's order", async () => {
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, sample);
  render(
    <BudgetCollectionsProvider value={collections}>
      <TodayProvider value={IsoDateSchema.parse("2026-12-07")}>
        <ActionToastProvider>
          <ComparePageWithDetailState />
        </ActionToastProvider>
      </TodayProvider>
    </BudgetCollectionsProvider>,
  );
  const user = userEvent.setup();
  expect(screen.queryByRole("button", { name: "Dagligvarer" })).toBeNull();

  await user.click(await screen.findByRole("button", { name: "Take-away" }));
  await screen.findByRole("dialog", { name: "Take-away" });

  await user.keyboard("j");
  await screen.findByRole("dialog", { name: "Frisør" });
});
