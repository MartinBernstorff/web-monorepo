import { expect, test } from "vitest";

import {
  accountOwnerMap,
  actualFlows,
  actualFor,
  addDays,
  badness,
  budgetFlows,
  jointTransferAmounts,
} from "./budget-math.ts";
import {
  AccountSchema,
  CategorySchema,
  IsoDateSchema,
  JointTransferSchema,
  TransactionSchema,
} from "./schemas.ts";
import type { CategoryType, Horizon, Owner } from "./schemas.ts";

const today = IsoDateSchema.parse("2026-12-07");

const NO_BUDGETS = { martin: 0, vibeke: 0, joint: 0 };

function category(
  type: CategoryType,
  horizon: Horizon = "1m",
  budgets: Record<Owner, number> = NO_BUDGETS,
) {
  return CategorySchema.parse({
    id: `${type}-${horizon}`,
    name: type,
    parent: "Group",
    type,
    horizon,
    budgets,
    sheetOrder: 0,
  });
}

const accountOwners = accountOwnerMap(
  [
    { id: "lon", owner: "martin" },
    { id: "vlon", owner: "vibeke" },
    { id: "faelles", owner: "joint" },
  ].map((account) =>
    AccountSchema.parse({ ...account, name: account.id, kind: "liquid", balance: 0 }),
  ),
);

function transaction(
  date: string,
  amount: number,
  categoryId: string | null,
  accountId = "lon",
  counterpartAccountId: string | null = null,
) {
  return TransactionSchema.parse({
    id: `${date}-${amount}-${accountId}`,
    date,
    description: "x",
    amount,
    categoryId,
    accountId,
    counterpartAccountId,
  });
}

test("addDays crosses month and year boundaries", () => {
  expect(addDays(today, -7)).toBe("2026-11-30");
  expect(addDays(IsoDateSchema.parse("2026-01-01"), -1)).toBe("2025-12-31");
});

test("actual is the monthly average over the category's horizon, window end inclusive and start exclusive", () => {
  const quarterly = category("variable", "3m");
  const transactions = [
    transaction("2026-12-07", 300, quarterly.id),
    transaction("2026-09-08", 600, quarterly.id),
    transaction("2026-09-07", 10_000, quarterly.id),
    transaction("2026-12-08", 10_000, quarterly.id),
    transaction("2026-12-01", 10_000, "other"),
  ];

  expect(
    actualFor({ category: quarterly, transactions, accountOwners, owners: ["martin"], today }),
  ).toBe(300);
});

test("actual counts only accounts whose owner is in the owner list", () => {
  const monthly = category("variable", "1m");
  const transactions = [
    transaction("2026-12-01", 100, monthly.id, "lon"),
    transaction("2026-12-01", 20, monthly.id, "vlon"),
    transaction("2026-12-01", 3, monthly.id, "faelles"),
  ];
  const actual = (owners: Owner[]) =>
    actualFor({ category: monthly, transactions, accountOwners, owners, today });

  expect(actual(["martin", "joint"])).toBe(103);
  expect(actual(["vibeke", "joint"])).toBe(23);
  expect(actual(["martin", "vibeke", "joint"])).toBe(123);
});

test("income actuals are positive for money received", () => {
  const income = category("income", "1m");

  expect(
    actualFor({
      category: income,
      transactions: [transaction("2026-12-01", -30_000, income.id)],
      accountOwners,
      owners: ["martin"],
      today,
    }),
  ).toBe(30_000);
});

test("an explicit window overrides the horizon", () => {
  const yearly = category("variable", "1y");

  expect(
    actualFor({
      category: yearly,
      transactions: [
        transaction("2026-12-01", 1200, yearly.id),
        transaction("2026-01-01", 1200, yearly.id),
      ],
      accountOwners,
      owners: ["martin"],
      today,
      window: { months: 1, days: 30 },
    }),
  ).toBe(1200);
});

test.each([
  ["fixed", 1200, 1000, 200],
  ["variable", 800, 1000, -200],
  ["income", 1200, 1000, -200],
  ["saving", 800, 1000, 200],
  ["debt", 800, 1000, 200],
] as const)(
  "badness of %s with actual %d and budget %d is %d",
  (type, actual, budget, expected) => {
    expect(badness(type, actual, budget)).toBe(expected);
  },
);

test("budget flows sum the scope's owner budgets per type and skip transfers", () => {
  const categories = [
    category("income", "1m", { martin: 30_000, vibeke: 25_000, joint: 0 }),
    category("fixed", "1m", { martin: 0, vibeke: 0, joint: 9_000 }),
    category("variable", "1w", { martin: 1_000, vibeke: 2_000, joint: 4_000 }),
    category("saving", "1m", { martin: 3_000, vibeke: 0, joint: 0 }),
    category("debt", "1m", { martin: 0, vibeke: 0, joint: 7_000 }),
    category("transfer", "1m", { martin: 99_999, vibeke: 99_999, joint: 99_999 }),
  ];

  expect(budgetFlows({ categories, scope: "martin" })).toEqual({
    income: 30_000,
    transfersIn: 0,
    fixed: 9_000,
    variable: 5_000,
    saving: 3_000,
    debt: 7_000,
    consumption: 14_000,
    netWorthChange: 10_000,
    cashflow: 6_000,
  });
  expect(budgetFlows({ categories, scope: "all" }).cashflow).toBe(55_000 - 16_000 - 10_000);
});

test("budget flows count the other person's joint transfers as money in, except in the all scope", () => {
  const categories = [category("fixed", "1m", { martin: 0, vibeke: 0, joint: 10_000 })];
  const jointTransfers = jointTransferAmounts(
    [
      { owner: "martin", monthlyAmount: 6_000 },
      { owner: "vibeke", monthlyAmount: 4_000 },
    ].map((row) => JointTransferSchema.parse(row)),
  );

  expect(budgetFlows({ categories, scope: "martin", jointTransfers }).transfersIn).toBe(4_000);
  expect(budgetFlows({ categories, scope: "vibeke", jointTransfers }).transfersIn).toBe(6_000);
  expect(budgetFlows({ categories, scope: "all", jointTransfers }).transfersIn).toBe(0);
  expect(jointTransferAmounts([])).toEqual({ martin: 0, vibeke: 0 });
});

test("actual flows average the scope's categorized rows, and transfers within the scope cancel out", () => {
  const categories = [
    category("income"),
    category("fixed"),
    category("variable"),
    category("transfer"),
  ];
  const transactions = [
    transaction("2026-12-01", -30_000, "income-1m"),
    transaction("2026-12-01", 9_000, "fixed-1m", "faelles"),
    transaction("2026-12-02", 500, "variable-1m"),
    transaction("2026-12-03", 999, null),
    transaction("2026-11-01", 700, "variable-1m"),
    transaction("2026-12-01", 6_000, "transfer-1m", "lon", "faelles"),
    transaction("2026-12-01", -6_000, "transfer-1m", "faelles", "lon"),
    transaction("2026-12-01", 4_000, "transfer-1m", "vlon", "faelles"),
    transaction("2026-12-01", -4_000, "transfer-1m", "faelles", "vlon"),
  ];
  const oneMonth = { months: 1, days: 30 };
  const flowsFor = (scope: "martin" | "vibeke" | "all", window: typeof oneMonth) =>
    actualFlows({ categories, transactions, accountOwners, scope, today, window });

  expect(flowsFor("martin", oneMonth)).toEqual({
    income: 30_000,
    transfersIn: 4_000,
    fixed: 9_000,
    variable: 500,
    saving: 0,
    debt: 0,
    consumption: 9_500,
    netWorthChange: 0,
    cashflow: 24_500,
  });
  expect(flowsFor("vibeke", oneMonth).transfersIn).toBe(6_000);
  expect(flowsFor("all", oneMonth).transfersIn).toBe(0);
  expect(flowsFor("martin", { months: 2, days: 60 }).variable).toBe(600);
});
