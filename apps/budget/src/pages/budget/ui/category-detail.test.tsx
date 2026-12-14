import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionToastProvider } from "@web-monorepo/ui-lib";
import { useState } from "react";
import { expect, test } from "vitest";

import {
  AccountSchema,
  BudgetCollectionsProvider,
  CategorySchema,
  InputSchema,
  IsoDateSchema,
  TodayProvider,
  TransactionSchema,
  createBudgetCollections,
  seedSampleDataIfEmpty,
} from "../../../entities/budget/index.ts";
import type { CategoryId } from "../../../entities/budget/index.ts";
import type { BudgetView } from "../model/view.ts";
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
  inputs: [
    InputSchema.parse({
      id: "share",
      name: "Home charging share",
      definition: { kind: "entered", value: 0.8, unit: "" },
    }),
  ],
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
  const [view, setView] = useState<BudgetView>({});
  return (
    <BudgetPage
      scope="all"
      view={view}
      onViewChange={setView}
      scenarioView={{}}
      onScenarioViewChange={() => {}}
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
  await user.keyboard("s");
  expect(
    screen
      .getByRole("columnheader", { name: /vs\. budget/u, hidden: true })
      .getAttribute("aria-sort"),
  ).toBe("descending");

  await user.keyboard("{Escape}");
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

test("a derived budget is read-only and follows its lines, and making it plain keeps the result", async () => {
  const { user, dialog } = await openGroceriesDetail();
  const totalRow = () => within(dialog).getByText("Total").closest("tr");
  const martinBudget = () =>
    within(dialog).queryByRole("textbox", { name: "Martin budget for Dagligvarer" });

  await user.click(within(dialog).getByRole("heading", { name: "Dagligvarer" }));
  await user.keyboard("d");

  await waitFor(() => {
    expect(martinBudget()).toBeNull();
  });
  await user.type(
    within(dialog).getByRole("combobox", { name: "Formula for Budget" }),
    " * 2{Enter}",
  );
  await waitFor(() => {
    expect(totalRow()?.textContent).toContain("kr 5.800");
  });

  await user.click(within(dialog).getByRole("heading", { name: "Dagligvarer" }));
  await user.keyboard("d");

  await waitFor(() => {
    expect(martinBudget()).toHaveProperty("value", "5.800");
  });
  expect(within(dialog).queryByRole("region", { name: "Budget lines" })).toBeNull();
});

test("typing { in a formula picks an input by name", async () => {
  const { user, dialog } = await openGroceriesDetail();
  await user.click(within(dialog).getByRole("heading", { name: "Dagligvarer" }));
  await user.keyboard("d");
  const formula = await within(dialog).findByRole("combobox", { name: "Formula for Budget" });

  await user.clear(formula);
  await user.type(formula, "{{home ch");
  expect(within(dialog).getByRole("option", { name: /Home charging share/u })).toBeDefined();
  await user.keyboard("{Enter}* 1.000 kr/month{Enter}");

  expect(formula).toHaveProperty("value", "{Home charging share} * 1.000 kr/month");
  await waitFor(() => {
    expect(within(dialog).getByText("Total").closest("tr")?.textContent).toContain("kr 800");
  });
});

test("adding a budget line focuses its name", async () => {
  const { user, dialog } = await openGroceriesDetail();
  await user.click(within(dialog).getByRole("heading", { name: "Dagligvarer" }));
  await user.keyboard("d");
  await within(dialog).findByRole("region", { name: "Budget lines" });

  await user.keyboard("n");

  const name = await within(dialog).findByRole("textbox", { name: "Name of Line 1" });
  expect(document.activeElement).toBe(name);
  await user.keyboard("Car{Enter}");
  expect(await within(dialog).findByRole("textbox", { name: "Name of Car" })).toBeDefined();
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

async function waitForDetailToClose() {
  await waitFor(() => {
    expect(screen.queryByRole("button", { name: "Next category" })).toBeNull();
  });
}

async function openTakeawayDetail() {
  const context = await openGroceriesDetail();
  await context.user.click(within(context.dialog).getByRole("heading", { name: "Dagligvarer" }));
  await context.user.keyboard("k");
  return { ...context, dialog: await screen.findByRole("dialog", { name: "Take-away" }) };
}

test("an unused category moves to a scenario, leaving the real budget, and Undo brings it back", async () => {
  const { user, dialog } = await openGroceriesDetail();
  await user.click(within(dialog).getByRole("heading", { name: "Dagligvarer" }));
  await user.keyboard("{Escape}");
  await waitForDetailToClose();
  await user.click(screen.getByRole("button", { name: /^New scenario/u }));
  await user.type(await screen.findByRole("textbox", { name: "Scenario name" }), "Kid");
  await user.click(screen.getByRole("button", { name: /^Create/u }));
  await screen.findByText("Created Kid");

  await user.click(screen.getByRole("button", { name: "Dagligvarer" }));
  const groceries = await screen.findByRole("dialog", { name: "Dagligvarer" });
  expect(within(groceries).getByRole("button", { name: /^Move to scenario/u })).toHaveProperty(
    "disabled",
    true,
  );
  await user.click(within(groceries).getByRole("heading", { name: "Dagligvarer" }));
  await user.keyboard("k");
  const takeaway = await screen.findByRole("dialog", { name: "Take-away" });
  await user.click(within(takeaway).getByRole("button", { name: /^Move to scenario/u }));
  const scenarios = await screen.findByRole("group", { name: "Move to scenario" });
  await user.click(within(scenarios).getByRole("button", { name: "Kid" }));

  await screen.findByText("Moved Take-away to Kid");
  await waitForDetailToClose();
  expect(screen.queryByRole("button", { name: "Take-away" })).toBeNull();

  await user.click(screen.getByRole("button", { name: "Undo" }));
  await screen.findByRole("button", { name: "Take-away" });
});

test("renaming checks the name is free, and Undo restores the old name", async () => {
  const { user, dialog } = await openGroceriesDetail();

  await user.click(within(dialog).getByRole("button", { name: /^Rename/u }));
  const name = within(dialog).getByRole("textbox", { name: "Name" });
  await user.clear(name);
  await user.type(name, "take-AWAY");
  expect(within(dialog).getByRole("alert").textContent).toBe("Take-away already exists.");

  await user.clear(name);
  await user.type(name, "Mad{Enter}");
  await screen.findByText("Dagligvarer renamed to Mad");
  await screen.findByRole("dialog", { name: "Mad" });

  await user.click(screen.getByRole("button", { name: "Undo" }));
  await screen.findByRole("dialog", { name: "Dagligvarer" });
});

test("archiving hides a category from the budget until archived ones are shown, and Restore brings it back", async () => {
  const { user, dialog } = await openTakeawayDetail();

  await user.click(within(dialog).getByRole("button", { name: /^Archive/u }));
  await screen.findByText("Take-away archived");
  await user.click(within(dialog).getByRole("heading", { name: /^Take-away/u }));
  await user.keyboard("{Escape}");
  await waitForDetailToClose();
  expect(screen.queryByRole("button", { name: "Take-away" })).toBeNull();

  await user.click(screen.getByRole("button", { name: /Show archived/u }));
  await user.click(screen.getByRole("button", { name: "Take-away" }));
  const archived = await screen.findByRole("dialog", { name: /· Archived/u });
  await user.click(within(archived).getByRole("button", { name: /^Restore/u }));
  await screen.findByText("Take-away restored");
  await user.click(within(archived).getByRole("heading", { name: /^Take-away/u }));
  await user.keyboard("{Escape}");
  await waitForDetailToClose();
  await user.click(screen.getByRole("button", { name: /Hide archived/u }));
  expect(screen.getByRole("button", { name: "Take-away" })).toBeDefined();
});

test("only a category no transaction uses can be deleted, and Undo brings it back", async () => {
  const { user, dialog } = await openGroceriesDetail();
  expect(within(dialog).getByRole("button", { name: /^Delete/u })).toHaveProperty("disabled", true);
  expect(within(dialog).getByText(/can only be archived/u)).toBeDefined();

  await user.click(within(dialog).getByRole("heading", { name: "Dagligvarer" }));
  await user.keyboard("k");
  const takeaway = await screen.findByRole("dialog", { name: "Take-away" });
  await user.click(within(takeaway).getByRole("button", { name: /^Delete/u }));
  const confirm = await screen.findByRole("alertdialog");
  await user.click(within(confirm).getByRole("button", { name: /^Delete/u }));
  await screen.findByText("Deleted Take-away");
  await waitFor(() => {
    expect(screen.queryByRole("button", { name: "Take-away" })).toBeNull();
  });

  await user.click(screen.getByRole("button", { name: "Undo" }));
  await screen.findByRole("button", { name: "Take-away" });
});

test("an added category opens its details, ready for a budget", async () => {
  const { user } = await openGroceriesDetail();
  await user.keyboard("{Escape}");
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  await user.click(screen.getByRole("button", { name: /^Add category/u }));
  const form = await screen.findByRole("dialog", { name: "Add category" });
  await user.type(within(form).getByRole("textbox", { name: "Name" }), "Kaffe");
  await user.type(within(form).getByRole("combobox", { name: "Group" }), "Mad");
  await user.click(within(form).getByRole("button", { name: /^Add category/u }));

  await screen.findByText("Added Kaffe to Mad");
  await screen.findByRole("dialog", { name: "Kaffe" });
});

test("moving a category to another group, and Undo moves it back", async () => {
  const { user, dialog } = await openGroceriesDetail();

  await user.click(within(dialog).getByRole("button", { name: /^Change group/u }));
  await user.type(
    within(dialog).getByRole("combobox", { name: "Group" }),
    "{Control>}a{/Control}Hverdag",
  );
  await user.click(within(dialog).getByRole("button", { name: /^Move to new group/u }));

  await screen.findByText("Dagligvarer moved to Hverdag");
  expect(within(dialog).getByText(/^Hverdag ·/u)).toBeDefined();

  await user.click(screen.getByRole("button", { name: "Undo" }));
  await within(dialog).findByText(/^Mad ·/u);
});
