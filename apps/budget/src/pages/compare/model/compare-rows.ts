import { z } from "zod";

import { actualFor, scopeWeights } from "../../../entities/budget/index.ts";
import type { Category, IsoDate, Person, Transaction } from "../../../entities/budget/index.ts";

export const CompareMeasureSchema = z.enum(["actual", "budget"]);
export type CompareMeasure = z.infer<typeof CompareMeasureSchema>;

export const CompareViewSchema = z.object({
  measure: CompareMeasureSchema.optional(),
  equal: z.boolean().optional(),
});
export type CompareView = z.infer<typeof CompareViewSchema>;

const SPENDING_TYPES = new Set(["fixed", "variable"]);

function figuresFor({
  category,
  person,
  transactions,
  today,
}: {
  category: Category;
  person: Person;
  transactions: readonly Transaction[];
  today: IsoDate;
}) {
  return {
    budget: category.budgets[person],
    actual: actualFor({ category, transactions, weights: scopeWeights(person), today }),
  };
}

export function isEqualRow(row: { diff: number }) {
  return Math.round(row.diff) === 0;
}

export function buildCompareRows({
  categories,
  transactions,
  today,
  measure,
}: {
  categories: readonly Category[];
  transactions: readonly Transaction[];
  today: IsoDate;
  measure: CompareMeasure;
}) {
  return categories
    .filter((category) => SPENDING_TYPES.has(category.type) && !category.archived)
    .map((category) => {
      const martin = figuresFor({ category, person: "martin", transactions, today });
      const vibeke = figuresFor({ category, person: "vibeke", transactions, today });
      return { category, martin, vibeke, diff: martin[measure] - vibeke[measure] };
    })
    .filter(({ martin, vibeke }) => [martin, vibeke].some((f) => f.budget !== 0 || f.actual !== 0))
    .toSorted((a, b) => b.diff - a.diff || a.category.name.localeCompare(b.category.name, "da-DK"));
}

export type CompareRow = ReturnType<typeof buildCompareRows>[number];
