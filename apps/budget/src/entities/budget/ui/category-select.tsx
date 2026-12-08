import { SelectCombobox } from "@web-monorepo/ui-lib";
import type { SelectComboboxOption, SelectComboboxProps } from "@web-monorepo/ui-lib";

import { groupByParent } from "../model/category.ts";
import type { Category, CategoryId } from "../model/schemas.ts";

const UNCATEGORIZED = "";
type CategoryValue = CategoryId | typeof UNCATEGORIZED;

export function CategorySelect({
  categories,
  value,
  onCategoryChange,
  ...props
}: Omit<SelectComboboxProps<CategoryValue>, "options" | "value" | "onValueChange"> & {
  categories: readonly Category[];
  value: CategoryId | null;
  onCategoryChange: (category: Category | null) => void;
}) {
  const options: SelectComboboxOption<CategoryValue>[] = [
    { value: UNCATEGORIZED, label: "Uncategorized" },
    ...groupByParent(
      categories.filter((category) => !category.archived || category.id === value),
    ).flatMap((group) =>
      group.categories.map((category) => ({
        value: category.id,
        label: category.name,
        group: group.parent,
      })),
    ),
  ];

  return (
    <SelectCombobox
      className="min-w-40"
      options={options}
      value={value ?? UNCATEGORIZED}
      onValueChange={(selected) => {
        onCategoryChange(categories.find((category) => category.id === selected) ?? null);
      }}
      {...props}
    />
  );
}
