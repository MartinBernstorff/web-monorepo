import { expect, test } from "vitest";

import {
  actualFlows,
  actualFor,
  addDays,
  badness,
  budgetFlows,
  roundVariance,
} from "./budget-math.ts";
import { CategorySchema, IsoDateSchema, TransactionSchema } from "./schemas.ts";
import type { CategoryType, Horizon, Owner, Person } from "./schemas.ts";
import type { OwnerWeights } from "./scope.ts";

const today = IsoDateSchema.parse("2026-12-07");

const NO_BUDGETS = { martin: 0, vibeke: 0 };

function category(
  type: CategoryType,
  horizon: Horizon = "1m",
  budgets: Record<Person, number> = NO_BUDGETS,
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

const OWNER_BY_ACCOUNT: Record<string, Owner> = { lon: "martin", vlon: "vibeke", faelles: "joint" };

function transaction(
  date: string,
  amount: number,
  categoryId: string | null,
  accountId = "lon",
  counterpartAccountId: string | null = null,
  shares?: Partial<Record<Owner, number>>,
) {
  return TransactionSchema.parse({
    id: `${date}-${amount}-${accountId}`,
    date,
    description: "x",
    amount,
    categoryId,
    accountId,
    counterpartAccountId,
    shares: shares ?? {
      [OWNER_BY_ACCOUNT[accountId] ?? "joint"]: amount,
    },
  });
}

test.each([
  [1234, 1001, 1200],
  [-1251, 5000, -1300],
  [1234, 1000, 1250],
  [74, 201, 50],
  [-76, 300, -100],
  [74, 200, 70],
  [-6, 0, -10],
  [4, 150, 0],
])(
  "roundVariance(%d, budget %d) is %d: hundreds above kr 1k, fifties above kr 200, tens below",
  (diff, budget, expected) => {
    expect(roundVariance(diff, budget)).toBe(expected);
  },
);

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

  expect(actualFor({ category: quarterly, transactions, weights: { martin: 1 }, today })).toBe(300);
});

test("actual sums each owner's share of the rows, scaled by its weight", () => {
  const monthly = category("variable", "1m");
  const transactions = [
    transaction("2026-12-01", 100, monthly.id, "lon"),
    transaction("2026-12-01", 20, monthly.id, "vlon"),
    transaction("2026-12-01", 3, monthly.id, "faelles"),
    transaction("2026-12-02", 180, monthly.id, "faelles", null, {
      martin: 90,
      vibeke: 60,
      joint: 30,
    }),
  ];
  const actual = (weights: OwnerWeights) =>
    actualFor({ category: monthly, transactions, weights, today });

  expect(actual({ martin: 1 })).toBe(190);
  expect(actual({ vibeke: 1 })).toBe(80);
  expect(actual({ joint: 1 })).toBe(33);
  expect(actual({ martin: 1, vibeke: 1, joint: 1 })).toBe(303);
  expect(actual({ martin: 1, joint: 0.5 })).toBe(206.5);
});

test("income actuals are positive for money received", () => {
  const income = category("income", "1m");

  expect(
    actualFor({
      category: income,
      transactions: [transaction("2026-12-01", -30_000, income.id)],
      weights: { martin: 1 },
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
      weights: { martin: 1 },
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

test("budget flows sum the scope's people's budgets per type and skip transfers and archived categories", () => {
  const categories = [
    category("income", "1m", { martin: 30_000, vibeke: 25_000 }),
    category("fixed", "1m", { martin: 4_500, vibeke: 4_500 }),
    category("variable", "1w", { martin: 3_000, vibeke: 4_000 }),
    category("saving", "1m", { martin: 3_000, vibeke: 0 }),
    category("debt", "1m", { martin: 3_500, vibeke: 3_500 }),
    category("transfer", "1m", { martin: 99_999, vibeke: 99_999 }),
    { ...category("fixed", "1y", { martin: 99_999, vibeke: 99_999 }), archived: true },
  ];

  expect(budgetFlows({ categories, scope: "martin" })).toEqual({
    income: 30_000,
    transfersIn: 0,
    fixed: 4_500,
    variable: 3_000,
    saving: 3_000,
    debt: 3_500,
    consumption: 7_500,
    netWorthChange: 6_500,
    cashflow: 16_000,
  });
  expect(budgetFlows({ categories, scope: "all" }).cashflow).toBe(55_000 - 16_000 - 10_000);
});

test("budget flows count half of each joint transfer as moving between the two people, except in the all scope", () => {
  const categories = [category("fixed", "1m", { martin: 5_000, vibeke: 5_000 })];
  const jointTransfers = { martin: 6_000, vibeke: 4_000 };

  expect(budgetFlows({ categories, scope: "martin", jointTransfers }).transfersIn).toBe(-1_000);
  expect(budgetFlows({ categories, scope: "vibeke", jointTransfers }).transfersIn).toBe(1_000);
  expect(budgetFlows({ categories, scope: "all", jointTransfers }).transfersIn).toBe(0);
});

test("actual flows average the scope's categorized rows with half of each joint row, and transfers within the scope cancel out", () => {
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
    actualFlows({ categories, transactions, scope, today, window });

  expect(flowsFor("martin", oneMonth)).toEqual({
    income: 30_000,
    transfersIn: -1_000,
    fixed: 4_500,
    variable: 500,
    saving: 0,
    debt: 0,
    consumption: 5_000,
    netWorthChange: 0,
    cashflow: 24_000,
  });
  expect(flowsFor("vibeke", oneMonth).transfersIn).toBe(1_000);
  expect(flowsFor("all", oneMonth).fixed).toBe(9_000);
  expect(flowsFor("all", oneMonth).transfersIn).toBe(0);
  expect(flowsFor("martin", { months: 2, days: 60 }).variable).toBe(600);
});
