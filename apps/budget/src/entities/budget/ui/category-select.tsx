import { NativeSelect } from "@web-monorepo/ui-lib";
import type { NativeSelectProps } from "@web-monorepo/ui-lib";

import { groupByParent } from "../model/category.ts";
import type { Category, CategoryId } from "../model/schemas.ts";

const UNCATEGORIZED_VALUE = "";

export function CategorySelect({
  categories,
  value,
  onCategoryChange,
  ...props
}: Omit<NativeSelectProps, "value" | "onChange" | "children"> & {
  categories: readonly Category[];
  value: CategoryId | null;
  onCategoryChange: (category: Category | null) => void;
}) {
  return (
    <NativeSelect
      value={value ?? UNCATEGORIZED_VALUE}
      onChange={(event) => {
        const selectedId = event.currentTarget.value;
        onCategoryChange(categories.find((category) => category.id === selectedId) ?? null);
      }}
      {...props}
    >
      <option value={UNCATEGORIZED_VALUE}>— Uncategorized</option>
      {groupByParent(categories).map((group) => (
        <optgroup key={group.parent} label={group.parent}>
          {group.categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </optgroup>
      ))}
    </NativeSelect>
  );
}
