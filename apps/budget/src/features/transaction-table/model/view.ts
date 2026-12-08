import { z } from "zod";

import {
  AccountIdSchema,
  CategoryIdSchema,
  DkkSchema,
  IsoDateSchema,
  SearchQuerySchema,
} from "../../../entities/budget/index.ts";
import type { IsoDate } from "../../../entities/budget/index.ts";

export const SORTABLE_COLUMNS = [
  "date",
  "description",
  "account",
  "amount",
  "category",
  "note",
] as const;
const SortableColumnSchema = z.enum(SORTABLE_COLUMNS);

const SortSchema = z.templateLiteral([z.enum(["", "-"]), SortableColumnSchema]);
type Sort = z.infer<typeof SortSchema>;
const DEFAULT_SORT: Sort = "-date";

export const UNCATEGORIZED = "none";
export const CategoryFilterValueSchema = z.union([z.literal(UNCATEGORIZED), CategoryIdSchema]);
export type CategoryFilterValue = z.infer<typeof CategoryFilterValueSchema>;

export const DirectionSchema = z.enum(["out", "in"]);
export type Direction = z.infer<typeof DirectionSchema>;

export const TransactionViewSchema = z.object({
  q: SearchQuerySchema.optional(),
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  accounts: z.array(AccountIdSchema).optional(),
  categories: z.array(CategoryFilterValueSchema).optional(),
  dir: DirectionSchema.optional(),
  min: DkkSchema.optional(),
  max: DkkSchema.optional(),
  sort: SortSchema.optional(),
});
export type TransactionView = z.infer<typeof TransactionViewSchema>;

export const DateRangeSchema = TransactionViewSchema.pick({ from: true, to: true });
export type DateRange = z.infer<typeof DateRangeSchema>;
export const AmountFilterSchema = TransactionViewSchema.pick({ dir: true, min: true, max: true });
export type AmountFilter = z.infer<typeof AmountFilterSchema>;
const AccountFilterSchema = z.array(AccountIdSchema);
const CategoryFilterSchema = z.array(CategoryFilterValueSchema);

export function matchesDateRange(date: IsoDate, { from, to }: DateRange) {
  return (from === undefined || date >= from) && (to === undefined || date <= to);
}

export function matchesAmount(amount: number, { dir, min, max }: AmountFilter) {
  const magnitude = Math.abs(amount);
  return (
    (dir === undefined || (dir === "out" ? amount > 0 : amount < 0)) &&
    (min === undefined || magnitude >= min) &&
    (max === undefined || magnitude <= max)
  );
}

function definedOnly<T extends object>(value: T) {
  return Object.values(value).some((entry) => entry !== undefined) ? value : undefined;
}

function nonEmpty<T>(values: T[] | undefined) {
  return values === undefined || values.length === 0 ? undefined : values;
}

export function viewToColumnFilters(view: TransactionView) {
  return [
    { id: "date", value: definedOnly({ from: view.from, to: view.to }) },
    { id: "account", value: nonEmpty(view.accounts) },
    { id: "category", value: nonEmpty(view.categories) },
    { id: "amount", value: definedOnly({ dir: view.dir, min: view.min, max: view.max }) },
  ].filter((filter) => filter.value !== undefined);
}

export function columnFiltersToView(
  filters: readonly { id: string; value: unknown }[],
  view: TransactionView,
): TransactionView {
  const valueOf = (id: string) => filters.find((filter) => filter.id === id)?.value;
  const dates = DateRangeSchema.parse(valueOf("date") ?? {});
  const amount = AmountFilterSchema.parse(valueOf("amount") ?? {});
  return cleanView({
    q: view.q,
    sort: view.sort,
    ...dates,
    accounts: AccountFilterSchema.optional().parse(valueOf("account")),
    categories: CategoryFilterSchema.optional().parse(valueOf("category")),
    ...amount,
  });
}

export function viewToSorting(view: TransactionView) {
  const sort = view.sort ?? DEFAULT_SORT;
  const desc = sort.startsWith("-");
  return [{ id: SortableColumnSchema.parse(desc ? sort.slice(1) : sort), desc }];
}

export function sortingToView(
  sorting: readonly { id: string; desc: boolean }[],
  view: TransactionView,
): TransactionView {
  const first = sorting[0];
  const column = SortableColumnSchema.safeParse(first?.id);
  if (first === undefined || !column.success) {
    return cleanView({ ...view, sort: undefined });
  }
  const sort = SortSchema.parse(`${first.desc ? "-" : ""}${column.data}`);
  return cleanView({ ...view, sort });
}

export function cleanView(view: TransactionView): TransactionView {
  return {
    q: view.q?.trim() === "" ? undefined : view.q,
    from: view.from,
    to: view.to,
    accounts: nonEmpty(view.accounts),
    categories: nonEmpty(view.categories),
    dir: view.dir,
    min: view.min,
    max: view.max,
    sort: view.sort === DEFAULT_SORT ? undefined : view.sort,
  };
}

export function clearFilters(view: TransactionView): TransactionView {
  return { q: view.q, sort: view.sort };
}
