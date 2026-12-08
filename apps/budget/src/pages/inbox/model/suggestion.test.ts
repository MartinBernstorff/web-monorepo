import { describe, expect, test } from "vitest";

import {
  CategoryIdSchema,
  TransactionDescriptionSchema,
  TransactionIdSchema,
} from "../../../entities/budget/index.ts";
import type { CategoryType } from "../../../entities/budget/index.ts";
import { acceptSuggestionChanges, suggestCategoriesByMerchant } from "./suggestion.ts";

const category = (id: string, type: CategoryType = "variable", archived = false) => ({
  id: CategoryIdSchema.parse(id),
  type,
  archived,
});
const row = (id: string, description: string, categoryId: string | null) => ({
  id: TransactionIdSchema.parse(id),
  description: TransactionDescriptionSchema.parse(description),
  categoryId: categoryId === null ? null : CategoryIdSchema.parse(categoryId),
});
const merchant = (description: string) => TransactionDescriptionSchema.parse(description);

describe("suggestCategoriesByMerchant", () => {
  const categories = [
    category("groceries"),
    category("takeaway"),
    category("move", "transfer"),
    category("old", "variable", true),
  ];

  test.each([
    {
      name: "picks the category the merchant was used with most",
      rows: [
        row("1", "Netto", "takeaway"),
        row("2", "Netto", "groceries"),
        row("3", "Netto", "groceries"),
      ],
      expected: "groceries",
    },
    {
      name: "breaks ties by the first row seen",
      rows: [row("1", "Netto", "takeaway"), row("2", "Netto", "groceries")],
      expected: "takeaway",
    },
    {
      name: "ignores transfer categories",
      rows: [row("1", "Netto", "move"), row("2", "Netto", "move"), row("3", "Netto", "groceries")],
      expected: "groceries",
    },
    {
      name: "ignores archived categories",
      rows: [row("1", "Netto", "old"), row("2", "Netto", "old"), row("3", "Netto", "groceries")],
      expected: "groceries",
    },
    {
      name: "has no suggestion when the merchant was only ever transferred to",
      rows: [row("1", "Netto", "move")],
      expected: undefined,
    },
    {
      name: "has no suggestion for an unseen merchant",
      rows: [row("1", "Netto", null), row("2", "Føtex", "groceries")],
      expected: undefined,
    },
    {
      name: "matches the merchant exactly",
      rows: [row("1", "netto", "groceries")],
      expected: undefined,
    },
  ])("$name", ({ rows, expected }) => {
    expect(suggestCategoriesByMerchant(rows, categories).get(merchant("Netto"))).toBe(expected);
  });
});

test("acceptSuggestionChanges moves only uncategorized rows that have a suggestion", () => {
  const suggestions = new Map([[merchant("Netto"), CategoryIdSchema.parse("groceries")]]);
  const rows = [row("1", "Netto", null), row("2", "Netto", "takeaway"), row("3", "Steam", null)];

  expect(acceptSuggestionChanges(rows, suggestions)).toEqual([
    { key: "1", before: { categoryId: null }, after: { categoryId: "groceries" } },
  ]);
});
