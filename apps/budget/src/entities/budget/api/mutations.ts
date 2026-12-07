import { formatDkk } from "@web-monorepo/ui-lib";

import { runUndoable } from "../../../shared/lib/undo.ts";
import { CATEGORY_TYPE_LABELS, HORIZONS } from "../model/category.ts";
import { invertRowChanges, recategorizeChanges } from "../model/row-change.ts";
import type { RowChange } from "../model/row-change.ts";
import { OWNER_LABELS } from "../model/scope.ts";
import type {
  Category,
  CategoryId,
  CategoryType,
  Dkk,
  Horizon,
  Owner,
  Transaction,
} from "../model/schemas.ts";
import type { BudgetCollections } from "./collections.ts";

type UpdatableCollection<Key extends string, Draft extends object> = {
  update: (keys: Key[], callback: (drafts: Draft[]) => void) => unknown;
};

export function commitRowChanges<Key extends string, Row extends object, Draft extends object>(
  collection: UpdatableCollection<Key, Draft>,
  changes: readonly RowChange<Key, Row>[],
) {
  if (changes.length === 0) {
    return;
  }
  collection.update(
    changes.map((change) => change.key),
    (drafts) => {
      drafts.forEach((draft, index) => {
        Object.assign(draft, changes[index]?.after);
      });
    },
  );
}

export function runUndoableRowChanges<
  Key extends string,
  Row extends object,
  Draft extends object,
>({
  collection,
  changes,
  message,
}: {
  collection: UpdatableCollection<Key, Draft>;
  changes: readonly RowChange<Key, Row>[];
  message: string;
}) {
  if (changes.length === 0) {
    return;
  }
  runUndoable({
    message,
    apply: () => {
      commitRowChanges(collection, changes);
    },
    revert: () => {
      commitRowChanges(collection, invertRowChanges(changes));
    },
  });
}

export function recategorizeTransactions({
  collections,
  transactions,
  category,
}: {
  collections: BudgetCollections;
  transactions: readonly Transaction[];
  category: Pick<Category, "id" | "name"> | null;
}) {
  const categoryId: CategoryId | null = category?.id ?? null;
  const changes = recategorizeChanges(transactions, categoryId);
  const rows = changes.length === 1 ? "1 row" : `${changes.length} rows`;
  runUndoableRowChanges({
    collection: collections.transactions,
    changes,
    message: `${rows} moved to ${category?.name ?? "Uncategorized"}`,
  });
}

export function setCategoryBudget({
  collections,
  category,
  owner,
  budget,
}: {
  collections: BudgetCollections;
  category: Category;
  owner: Owner;
  budget: Dkk;
}) {
  const before = category.budgets;
  if (before[owner] === budget) {
    return;
  }
  runUndoableRowChanges({
    collection: collections.categories,
    changes: [
      {
        key: category.id,
        before: { budgets: before },
        after: { budgets: { ...before, [owner]: budget } },
      },
    ],
    message: `${category.name} · ${OWNER_LABELS[owner]} budget ${formatDkk(before[owner])} → ${formatDkk(budget)}`,
  });
}

export function setCategoryType({
  collections,
  category,
  type,
}: {
  collections: BudgetCollections;
  category: Category;
  type: CategoryType;
}) {
  runUndoableRowChanges({
    collection: collections.categories,
    changes:
      category.type === type
        ? []
        : [{ key: category.id, before: { type: category.type }, after: { type } }],
    message: `${category.name} is now ${CATEGORY_TYPE_LABELS[type].toLowerCase()}`,
  });
}

export function setCategoryHorizon({
  collections,
  category,
  horizon,
}: {
  collections: BudgetCollections;
  category: Category;
  horizon: Horizon;
}) {
  runUndoableRowChanges({
    collection: collections.categories,
    changes:
      category.horizon === horizon
        ? []
        : [{ key: category.id, before: { horizon: category.horizon }, after: { horizon } }],
    message: `${category.name} judged ${HORIZONS[horizon].label.toLowerCase()}`,
  });
}
