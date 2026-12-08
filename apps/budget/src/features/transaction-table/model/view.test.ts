import { expect, test } from "vitest";

import { IsoDateSchema } from "../../../entities/budget/index.ts";
import {
  TransactionViewSchema,
  columnFiltersToView,
  matchesAmount,
  matchesDateRange,
  sortingToView,
  viewToColumnFilters,
  viewToSorting,
} from "./view.ts";

const date = (value: string) => IsoDateSchema.parse(value);

test.each([
  [{ dir: "out" }, 250, true],
  [{ dir: "out" }, -250, false],
  [{ dir: "in" }, -250, true],
  [{ min: 100 }, -250, true],
  [{ min: 300 }, 250, false],
  [{ max: 300 }, -250, true],
  [{ max: 200 }, 250, false],
  [{ dir: "out", min: 100, max: 300 }, 250, true],
])("amount filter %o on %i matches: %s", (filter, amount, expected) => {
  expect(matchesAmount(amount, TransactionViewSchema.parse(filter))).toBe(expected);
});

test.each([
  [{}, "2026-12-01", true],
  [{ from: "2026-12-01" }, "2026-12-01", true],
  [{ from: "2026-12-02" }, "2026-12-01", false],
  [{ to: "2026-12-01" }, "2026-12-01", true],
  [{ from: "2026-11-01", to: "2026-11-30" }, "2026-12-01", false],
])("date range %o on %s matches: %s", (range, day, expected) => {
  expect(matchesDateRange(date(day), TransactionViewSchema.parse(range))).toBe(expected);
});

test("URL filters survive the round trip through table column filters", () => {
  const view = TransactionViewSchema.parse({
    q: "netto",
    from: "2026-12-01",
    accounts: ["lon"],
    categories: ["none", "groceries"],
    dir: "out",
    max: 500,
    sort: "amount",
  });

  expect(columnFiltersToView(viewToColumnFilters(view), view)).toEqual(view);
});

test("clearing a column filter drops its URL params", () => {
  const view = TransactionViewSchema.parse({ accounts: ["lon"], dir: "in" });
  const filters = viewToColumnFilters(view).filter((filter) => filter.id !== "amount");

  expect(columnFiltersToView(filters, view)).toEqual({ accounts: ["lon"] });
});

test("the default sort, newest first, is left out of the URL", () => {
  expect(viewToSorting({})).toEqual([{ id: "date", desc: true }]);
  expect(sortingToView([{ id: "date", desc: true }], {}).sort).toBeUndefined();
  expect(sortingToView([{ id: "amount", desc: false }], {}).sort).toBe("amount");
  expect(viewToSorting({ sort: "-category" })).toEqual([{ id: "category", desc: true }]);
  expect(sortingToView([{ id: "note", desc: false }], {}).sort).toBe("note");
});
