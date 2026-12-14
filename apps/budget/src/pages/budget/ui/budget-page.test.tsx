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
import type { ScenarioView } from "../../../widgets/scenario-bar/index.ts";
import type { BudgetView } from "../model/view.ts";
import { BudgetPage } from "./budget-page.tsx";

function StatefulBudgetPage() {
  const [view, setView] = useState<BudgetView>({});
  const [scenarioView, setScenarioView] = useState<ScenarioView>({});
  return (
    <BudgetPage
      scope="all"
      view={view}
      onViewChange={setView}
      scenarioView={scenarioView}
      onScenarioViewChange={setScenarioView}
      detailCategoryId={undefined}
      onDetailCategoryChange={() => {}}
      onShowTransactions={() => {}}
      detailTableView={{}}
      onDetailTableViewChange={() => {}}
      detailChartView={{}}
      onDetailChartViewChange={() => {}}
    />
  );
}

function categoryNames() {
  return screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("button")[0]?.textContent);
}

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
          <StatefulBudgetPage />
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

const groceriesBudget = () =>
  screen.getByRole("textbox", { name: "Martin budget for Dagligvarer" });

test("budget edits in a scenario leave the real budget alone, and turning it off shows the real budget", async () => {
  const { user, summary } = await renderBudgetPage();

  await user.click(screen.getByRole("button", { name: /^New scenario/u }));
  await user.type(await screen.findByRole("textbox", { name: "Scenario name" }), "Kid");
  await user.click(screen.getByRole("button", { name: /^Create/u }));
  await screen.findByRole("button", { name: "Delete Kid" });
  await user.click(groceriesBudget());
  await user.keyboard("3.500{Enter}");

  await screen.findByText("Dagligvarer · Martin kr 2.900 → kr 3.500 in Kid");
  expect(within(summary).getByText("+kr 26.000")).toBeDefined();
  expect(within(summary).getByText(/^[−-]kr 600$/u)).toBeDefined();

  await user.click(screen.getByRole("button", { name: /^Real budget/u }));
  await waitFor(() => {
    expect(groceriesBudget()).toHaveProperty("value", "2.900");
  });
  expect(within(summary).getByText("+kr 26.600")).toBeDefined();

  await user.click(screen.getByRole("button", { name: /^Kid/u }));
  await waitFor(() => {
    expect(groceriesBudget()).toHaveProperty("value", "3.500");
  });
});

test("a category added in a scenario can be derived, and its budget follows its lines", async () => {
  const { user } = await renderBudgetPage();
  await user.click(screen.getByRole("button", { name: /^New scenario/u }));
  await user.type(await screen.findByRole("textbox", { name: "Scenario name" }), "Car");
  await user.click(screen.getByRole("button", { name: /^Create/u }));
  await screen.findByRole("button", { name: "Delete Car" });

  await user.click(screen.getByRole("button", { name: /^Add category to Car/u }));
  const form = await screen.findByRole("dialog", { name: "Add category to Car" });
  await user.type(within(form).getByRole("textbox", { name: "Name" }), "Elbil");
  await user.type(within(form).getByRole("combobox", { name: "Group" }), "Mad");
  await user.click(within(form).getByRole("button", { name: /^Add category/u }));
  await user.click(await screen.findByRole("button", { name: "Elbil" }));
  const dialog = await screen.findByRole("dialog", { name: "Elbil" });
  await user.click(within(dialog).getByRole("button", { name: /^Make derived/u }));
  const formula = await within(dialog).findByRole("combobox", { name: "Formula for Budget" });
  await user.clear(formula);
  await user.type(formula, "1.200 kr/month{Enter}");
  await screen.findByText("Budget changed in Car");
  await user.keyboard("{Escape}{Escape}");

  await waitFor(() => {
    expect(screen.queryByRole("dialog", { name: "Elbil" })).toBeNull();
  });
  expect(screen.queryByRole("textbox", { name: "Martin budget for Elbil" })).toBeNull();
  expect(screen.getByLabelText("Martin budget for Elbil").textContent).toBe("kr 600");
});

test("sorts by variance by default, and by any column on its header", async () => {
  const { user } = await renderBudgetPage();
  expect(categoryNames()).toStrictEqual(["Løn", "Dagligvarer", "Gaver", "Take-away"]);

  await user.click(screen.getByRole("button", { name: "Category" }));

  expect(categoryNames()).toStrictEqual(["Dagligvarer", "Gaver", "Løn", "Take-away"]);
});

test("grouping puts each group's categories under a header with its budget subtotal", async () => {
  const { user } = await renderBudgetPage();

  await user.click(
    within(screen.getByRole("group", { name: "Group by" })).getByRole("button", { name: "Group" }),
  );

  const headers = screen
    .getAllByRole("rowheader")
    .map((header) => header.closest("tr")?.textContent);
  expect(headers).toStrictEqual([
    expect.stringMatching(/^Indtægter1.*kr 30\.000/u),
    expect.stringMatching(/^Mad2.*kr 3\.400.*kr 3\.100/u),
    expect.stringMatching(/^Andet1/u),
  ]);
  expect(
    screen.getAllByRole("row").map((row) => within(row).queryAllByRole("button")[0]?.textContent),
  ).toStrictEqual([
    "Category",
    undefined,
    "Løn",
    undefined,
    "Dagligvarer",
    "Take-away",
    undefined,
    "Gaver",
  ]);
});

test("column filters narrow the rows, and clearing them restores every category", async () => {
  const { user } = await renderBudgetPage();

  await user.click(screen.getByRole("button", { name: "Filter by type" }));
  await user.click(await screen.findByRole("checkbox", { name: /Income/u }));
  await user.keyboard("{Escape}");

  expect(categoryNames()).toStrictEqual(["Løn"]);

  await user.click(screen.getByRole("button", { name: "Clear filters" }));

  expect(categoryNames()).toHaveLength(4);
});

function groupOf(categoryName: string) {
  const row = screen.getByRole("button", { name: categoryName, hidden: true }).closest("tr");
  return row?.querySelectorAll("td")[1]?.textContent;
}

async function openEditGroups(user: ReturnType<typeof userEvent.setup>, group: string) {
  await user.click(screen.getByRole("button", { name: /^Edit groups/u }));
  const dialog = await screen.findByRole("dialog", { name: "Edit groups" });
  await user.click(within(dialog).getByRole("combobox", { name: "Group" }));
  await user.click(await screen.findByRole("option", { name: group }));
  return dialog;
}

test("renaming a group to another group's name merges them, and Undo splits them again", async () => {
  const { user } = await renderBudgetPage();
  const dialog = await openEditGroups(user, "Andet");

  const name = within(dialog).getByRole("combobox", { name: "New group name" });
  await user.clear(name);
  await user.type(name, "mad");
  await user.click(within(dialog).getByRole("button", { name: /^Merge into Mad/u }));

  await screen.findByText("Andet merged into Mad");
  expect(groupOf("Gaver")).toBe("Mad");

  await user.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => {
    expect(groupOf("Gaver")).toBe("Andet");
  });
});

test("only a group whose categories are unused can be deleted", async () => {
  const { user } = await renderBudgetPage();
  const dialog = await openEditGroups(user, "Mad");
  expect(within(dialog).getByRole("button", { name: /^Delete group/u })).toHaveProperty(
    "disabled",
    true,
  );

  await user.click(within(dialog).getByRole("combobox", { name: "Group" }));
  await user.click(await screen.findByRole("option", { name: "Andet" }));
  await user.click(within(dialog).getByRole("button", { name: /^Delete group/u }));
  const confirm = await screen.findByRole("alertdialog");
  await user.click(within(confirm).getByRole("button", { name: /^Delete/u }));

  await screen.findByText("Deleted Andet");
  expect(
    screen.queryByRole("textbox", { name: "Martin budget for Gaver", hidden: true }),
  ).toBeNull();
});
