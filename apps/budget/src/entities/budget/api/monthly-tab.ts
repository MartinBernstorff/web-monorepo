import { SheetTitleSchema } from "../../../shared/api/index.ts";
import { CategoryIdSchema, CategoryNameSchema, CategorySchema } from "../model/schemas.ts";
import type { Category, CategoryName, CategoryType } from "../model/schemas.ts";

export const MONTHLY_TAB_TITLE = SheetTitleSchema.parse("Monthly");

const NAME_COLUMN = 0;
const BUDGET_COLUMN = 3;
const PARENT_COLUMN = 4;
const NON_CATEGORY_ROWS = new Set(["Months in period"]);
const UNGROUPED_PARENT = "Andet";

const TYPE_BY_PARENT: Readonly<Record<string, CategoryType>> = {
  Hjemsafdrag: "debt",
  Hjemshusleje: "fixed",
  Opsparing: "saving",
};

export function parseKroner(cell: string) {
  const digits = cell.replace(/kr/iu, "").trim();
  if (digits === "" || digits === "-" || !/\d/u.test(digits)) {
    return 0;
  }
  const value = Number(digits.replaceAll(".", "").replace(",", "."));
  return Number.isFinite(value) ? Math.round(value) : 0;
}

function categoryId(name: CategoryName) {
  return CategoryIdSchema.parse(name.toLowerCase().replaceAll(/\s+/gu, "-"));
}

function inferType(parent: string, budget: number): CategoryType {
  if (budget < 0) {
    return "income";
  }
  return TYPE_BY_PARENT[parent] ?? "variable";
}

export function categoriesFromMonthlyRows(rows: readonly (readonly string[])[]): Category[] {
  const categories: Category[] = [];
  const seen = new Set<string>();
  for (const cells of rows.slice(1)) {
    const parsedName = CategoryNameSchema.safeParse(cells[NAME_COLUMN]?.trim());
    if (!parsedName.success || NON_CATEGORY_ROWS.has(parsedName.data)) {
      continue;
    }
    const name = parsedName.data;
    const id = categoryId(name);
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    const parent = cells[PARENT_COLUMN]?.trim() || UNGROUPED_PARENT;
    const budget = parseKroner(cells[BUDGET_COLUMN] ?? "");
    categories.push(
      CategorySchema.parse({
        id,
        name,
        parent,
        type: inferType(parent, budget),
        horizon: "1m",
        budgets: { martin: Math.abs(budget), vibeke: 0, joint: 0 },
        sheetOrder: categories.length,
      }),
    );
  }
  return categories;
}
