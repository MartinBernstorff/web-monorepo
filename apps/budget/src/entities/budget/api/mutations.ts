import { runUndoable } from "../../../shared/lib/undo.ts";
import { invertRowChanges, recategorizeChanges } from "../model/row-change.ts";
import type { RowChange } from "../model/row-change.ts";
import type { Category, CategoryId, Transaction } from "../model/schemas.ts";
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
