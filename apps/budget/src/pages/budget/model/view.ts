import { z } from "zod";

import {
  BudgetableTypeSchema,
  HorizonSchema,
  ParentGroupSchema,
  PersonSchema,
  SearchQuerySchema,
} from "../../../entities/budget/index.ts";

const SortableColumnSchema = z.enum([
  "category",
  "group",
  "type",
  "horizon",
  ...PersonSchema.options,
  "total",
  "actual",
  "variance",
]);

const SortSchema = z.templateLiteral([z.enum(["", "-"]), SortableColumnSchema]);
type Sort = z.infer<typeof SortSchema>;
const DEFAULT_SORT: Sort = "-variance";

export const BudgetGroupBySchema = z.enum(["none", "group", "type"]);
export type BudgetGroupBy = z.infer<typeof BudgetGroupBySchema>;

export const BudgetViewSchema = z.object({
  q: SearchQuerySchema.optional(),
  groups: z.array(ParentGroupSchema).optional(),
  types: z.array(BudgetableTypeSchema).optional(),
  horizons: z.array(HorizonSchema).optional(),
  sort: SortSchema.optional(),
  groupBy: BudgetGroupBySchema.optional(),
});
export type BudgetView = z.infer<typeof BudgetViewSchema>;
export type BudgetViewChange = (view: BudgetView, options?: { replace?: boolean }) => void;

function nonEmpty<T>(values: T[] | undefined) {
  return values === undefined || values.length === 0 ? undefined : values;
}

export function viewToColumnFilters(view: BudgetView) {
  return [
    { id: "group", value: nonEmpty(view.groups) },
    { id: "type", value: nonEmpty(view.types) },
    { id: "horizon", value: nonEmpty(view.horizons) },
  ].filter((filter) => filter.value !== undefined);
}

export function columnFiltersToView(
  filters: readonly { id: string; value: unknown }[],
  view: BudgetView,
): BudgetView {
  const valueOf = (id: string) => filters.find((filter) => filter.id === id)?.value;
  return cleanView({
    q: view.q,
    sort: view.sort,
    groupBy: view.groupBy,
    groups: z.array(ParentGroupSchema).optional().parse(valueOf("group")),
    types: z.array(BudgetableTypeSchema).optional().parse(valueOf("type")),
    horizons: z.array(HorizonSchema).optional().parse(valueOf("horizon")),
  });
}

export function viewToSorting(view: BudgetView) {
  const sort = view.sort ?? DEFAULT_SORT;
  const desc = sort.startsWith("-");
  return [{ id: SortableColumnSchema.parse(desc ? sort.slice(1) : sort), desc }];
}

export function sortingToView(
  sorting: readonly { id: string; desc: boolean }[],
  view: BudgetView,
): BudgetView {
  const first = sorting[0];
  const column = SortableColumnSchema.safeParse(first?.id);
  if (first === undefined || !column.success) {
    return cleanView({ ...view, sort: undefined });
  }
  return cleanView({ ...view, sort: SortSchema.parse(`${first.desc ? "-" : ""}${column.data}`) });
}

export function cleanView(view: BudgetView): BudgetView {
  return {
    q: view.q?.trim() === "" ? undefined : view.q,
    groups: nonEmpty(view.groups),
    types: nonEmpty(view.types),
    horizons: nonEmpty(view.horizons),
    sort: view.sort === DEFAULT_SORT ? undefined : view.sort,
    groupBy: view.groupBy === "none" ? undefined : view.groupBy,
  };
}

export function clearFilters(view: BudgetView): BudgetView {
  return { q: view.q, sort: view.sort, groupBy: view.groupBy };
}
