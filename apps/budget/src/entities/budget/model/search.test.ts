import { expect, test } from "vitest";

import { transactionMatchesSearch } from "./search.ts";
import {
  AccountNameSchema,
  CategoryNameSchema,
  SearchQuerySchema,
  TransactionDescriptionSchema,
} from "./schemas.ts";

const context = {
  category: { name: CategoryNameSchema.parse("Dagligvarer") },
  account: { name: AccountNameSchema.parse("Fælleskonto") },
};
const transaction = { description: TransactionDescriptionSchema.parse("Rema 1000") };

test.each([
  ["", true],
  ["   ", true],
  ["rema", true],
  ["REMA 1000", true],
  ["dagligvarer", true],
  ["fælles", true],
  ["FÆLLES", true],
  ["netto", false],
])("query %j matches description, category or account: %s", (query, matches) => {
  expect(transactionMatchesSearch(transaction, context, SearchQuerySchema.parse(query))).toBe(
    matches,
  );
});

test("an uncategorized transaction matches on its other fields only", () => {
  const uncategorized = { category: undefined, account: context.account };
  expect(
    transactionMatchesSearch(transaction, uncategorized, SearchQuerySchema.parse("rema")),
  ).toBe(true);
  expect(
    transactionMatchesSearch(transaction, uncategorized, SearchQuerySchema.parse("dagligvarer")),
  ).toBe(false);
});
