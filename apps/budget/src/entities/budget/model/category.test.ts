import { expect, test } from "vitest";

import { categoryNameProblem, categoryUsage, resolveGroup } from "./category.ts";
import { CategoryIdSchema, CategoryNameSchema, ParentGroupSchema } from "./schemas.ts";

const categories = [
  { id: CategoryIdSchema.parse("groceries"), name: CategoryNameSchema.parse("Dagligvarer") },
  { id: CategoryIdSchema.parse("takeaway"), name: CategoryNameSchema.parse("Take-away") },
];

test.each([
  { name: "Kaffe", renamingId: undefined, expected: undefined },
  { name: "  ", renamingId: undefined, expected: "Enter a name." },
  { name: " dagligVARER ", renamingId: undefined, expected: "Dagligvarer already exists." },
  { name: "dagligvarer", renamingId: "groceries", expected: undefined },
  { name: "Take-away", renamingId: "groceries", expected: "Take-away already exists." },
])("$name renaming $renamingId: $expected", ({ name, renamingId, expected }) => {
  expect(categoryNameProblem(categories, name, CategoryIdSchema.optional().parse(renamingId))).toBe(
    expected,
  );
});

const grouped = [{ parent: ParentGroupSchema.parse("Mad") }];

test.each([
  { input: " mad ", expected: "Mad" },
  { input: " Hverdag ", expected: "Hverdag" },
  { input: "  ", expected: undefined },
])("the group typed as $input resolves to $expected", ({ input, expected }) => {
  expect(resolveGroup(grouped, input)).toBe(expected);
});

test("usage counts the transactions and accounts that point at any of the categories", () => {
  const groceries = CategoryIdSchema.parse("groceries");
  const takeaway = CategoryIdSchema.parse("takeaway");
  const transactions = [{ categoryId: groceries }, { categoryId: takeaway }, { categoryId: null }];
  const accounts = [{ paydownCategoryId: takeaway }, { paydownCategoryId: null }];

  expect(categoryUsage(new Set([takeaway]), transactions, accounts)).toBe(2);
  expect(categoryUsage(new Set([groceries, takeaway]), transactions, accounts)).toBe(3);
  expect(categoryUsage(new Set(), transactions, accounts)).toBe(0);
});
