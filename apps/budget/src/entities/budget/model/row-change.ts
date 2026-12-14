import type { CategoryId, Transaction, TransactionId } from "./schemas.ts";

export type RowChange<Key extends string, Row extends object> = {
  key: Key;
  before: Partial<Row>;
  after: Partial<Row>;
};

export type RowEdit<Row> = { before?: Row | undefined; after?: Row | undefined };

export function invertRowChanges<Key extends string, Row extends object>(
  changes: readonly RowChange<Key, Row>[],
): RowChange<Key, Row>[] {
  return changes.map(({ key, before, after }) => ({ key, before: after, after: before }));
}

export function recategorizeChanges(
  transactions: readonly Pick<Transaction, "id" | "categoryId">[],
  categoryId: CategoryId | null,
): RowChange<TransactionId, Transaction>[] {
  return transactions
    .filter((transaction) => transaction.categoryId !== categoryId)
    .map((transaction) => ({
      key: transaction.id,
      before: { categoryId: transaction.categoryId },
      after: { categoryId },
    }));
}
