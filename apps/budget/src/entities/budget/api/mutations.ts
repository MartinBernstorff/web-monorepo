import { formatDkk } from "@web-monorepo/ui-lib";

import { runUndoable } from "../../../shared/lib/undo.ts";
import { CATEGORY_TYPE_LABELS, HORIZONS, nextSheetOrder } from "../model/category.ts";
import { invertRowChanges, recategorizeChanges } from "../model/row-change.ts";
import type { RowChange } from "../model/row-change.ts";
import { OWNER_LABELS } from "../model/scope.ts";
import { CategoryIdSchema, CategorySchema, SheetOrderSchema } from "../model/schemas.ts";
import type {
  Account,
  Category,
  CategoryId,
  CategoryName,
  CategoryType,
  Dkk,
  Horizon,
  IsoDate,
  JointTransfer,
  Owner,
  ParentGroup,
  Person,
  Transaction,
  TransactionNote,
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

function noteChangeMessage(before: TransactionNote, after: TransactionNote) {
  if (before === "") {
    return "Note added";
  }
  return after === "" ? "Note removed" : "Note updated";
}

export function setTransactionNote({
  collections,
  transaction,
  note,
}: {
  collections: BudgetCollections;
  transaction: Transaction;
  note: TransactionNote;
}) {
  runUndoableRowChanges({
    collection: collections.transactions,
    changes:
      transaction.note === note
        ? []
        : [{ key: transaction.id, before: { note: transaction.note }, after: { note } }],
    message: `${transaction.description} · ${noteChangeMessage(transaction.note, note)}`,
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
  owner: Person;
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

export function setAccountOwner({
  collections,
  account,
  owner,
}: {
  collections: BudgetCollections;
  account: Account;
  owner: Owner;
}) {
  runUndoableRowChanges({
    collection: collections.accounts,
    changes:
      account.owner === owner
        ? []
        : [{ key: account.id, before: { owner: account.owner }, after: { owner } }],
    message: `${account.name} is now owned by ${OWNER_LABELS[owner]}`,
  });
}

export function setJointTransfers({
  collections,
  transfers,
  message,
}: {
  collections: BudgetCollections;
  transfers: readonly JointTransfer[];
  message: string;
}) {
  const { jointTransfers } = collections;
  const changed = transfers
    .map((transfer) => ({ transfer, previous: jointTransfers.get(transfer.owner) }))
    .filter(({ transfer, previous }) => previous?.monthlyAmount !== transfer.monthlyAmount);
  if (changed.length === 0) {
    return;
  }
  const write = ({ owner, monthlyAmount }: JointTransfer) => {
    if (jointTransfers.has(owner)) {
      jointTransfers.update(owner, (draft) => {
        draft.monthlyAmount = monthlyAmount;
      });
    } else {
      jointTransfers.insert({ owner, monthlyAmount });
    }
  };
  runUndoable({
    message,
    apply: () => {
      changed.forEach(({ transfer }) => {
        write(transfer);
      });
    },
    revert: () => {
      changed.forEach(({ transfer, previous }) => {
        if (previous === undefined) {
          jointTransfers.delete(transfer.owner);
        } else {
          write(previous);
        }
      });
    },
  });
}

export function addCategory({
  collections,
  name,
  parent,
  type,
}: {
  collections: BudgetCollections;
  name: CategoryName;
  parent: ParentGroup;
  type: CategoryType;
}) {
  const category = CategorySchema.parse({
    id: CategoryIdSchema.parse(crypto.randomUUID()),
    name,
    parent,
    type,
    horizon: "1m",
    budgets: { martin: 0, vibeke: 0 },
    sheetOrder: SheetOrderSchema.parse(nextSheetOrder([...collections.categories.values()])),
  });
  runUndoable({
    message: `Added ${name} to ${parent}`,
    apply: () => {
      collections.categories.insert(category);
    },
    revert: () => {
      collections.categories.delete(category.id);
    },
  });
  return category;
}

export function renameCategory({
  collections,
  category,
  name,
}: {
  collections: BudgetCollections;
  category: Category;
  name: CategoryName;
}) {
  runUndoableRowChanges({
    collection: collections.categories,
    changes:
      category.name === name
        ? []
        : [{ key: category.id, before: { name: category.name }, after: { name } }],
    message: `${category.name} renamed to ${name}`,
  });
}

export function setCategoryArchived({
  collections,
  category,
  archived,
}: {
  collections: BudgetCollections;
  category: Category;
  archived: boolean;
}) {
  runUndoableRowChanges({
    collection: collections.categories,
    changes:
      category.archived === archived
        ? []
        : [{ key: category.id, before: { archived: category.archived }, after: { archived } }],
    message: `${category.name} ${archived ? "archived" : "restored"}`,
  });
}

export function markCategoryReviewed({
  collections,
  category,
  date,
}: {
  collections: BudgetCollections;
  category: Category;
  date: IsoDate;
}) {
  commitRowChanges(
    collections.categories,
    category.lastReviewed === date
      ? []
      : [
          {
            key: category.id,
            before: { lastReviewed: category.lastReviewed },
            after: { lastReviewed: date },
          },
        ],
  );
}

export function deleteCategory({
  collections,
  category,
}: {
  collections: BudgetCollections;
  category: Category;
}) {
  runUndoable({
    message: `Deleted ${category.name}`,
    apply: () => {
      collections.categories.delete(category.id);
    },
    revert: () => {
      collections.categories.insert(category);
    },
  });
}

export function setCategoryParent({
  collections,
  category,
  parent,
}: {
  collections: BudgetCollections;
  category: Category;
  parent: ParentGroup;
}) {
  runUndoableRowChanges({
    collection: collections.categories,
    changes:
      category.parent === parent
        ? []
        : [{ key: category.id, before: { parent: category.parent }, after: { parent } }],
    message: `${category.name} moved to ${parent}`,
  });
}

export function renameGroup({
  collections,
  from,
  to,
}: {
  collections: BudgetCollections;
  from: ParentGroup;
  to: ParentGroup;
}) {
  const categories = [...collections.categories.values()];
  const isMerge = from !== to && categories.some((category) => category.parent === to);
  runUndoableRowChanges({
    collection: collections.categories,
    changes:
      from === to
        ? []
        : categories
            .filter((category) => category.parent === from)
            .map((category) => ({
              key: category.id,
              before: { parent: from },
              after: { parent: to },
            })),
    message: isMerge ? `${from} merged into ${to}` : `${from} renamed to ${to}`,
  });
}

export function deleteGroup({
  collections,
  group,
}: {
  collections: BudgetCollections;
  group: ParentGroup;
}) {
  const categories = [...collections.categories.values()].filter(
    (category) => category.parent === group,
  );
  runUndoable({
    message: `Deleted ${group}`,
    apply: () => {
      collections.categories.delete(categories.map((category) => category.id));
    },
    revert: () => {
      collections.categories.insert(categories);
    },
  });
}
