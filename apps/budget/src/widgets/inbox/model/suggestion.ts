import type {
  Category,
  CategoryId,
  RowChange,
  Transaction,
  TransactionId,
} from "../../../entities/budget/index.ts";

type Merchant = Transaction["description"];

export function suggestCategoriesByMerchant(
  transactions: readonly Pick<Transaction, "description" | "categoryId">[],
  categories: readonly Pick<Category, "id" | "type" | "archived">[],
) {
  const suggestable = new Set(
    categories
      .filter((category) => category.type !== "transfer" && !category.archived)
      .map((category) => category.id),
  );
  const countsByMerchant = new Map<Merchant, Map<CategoryId, number>>();
  for (const { description, categoryId } of transactions) {
    if (categoryId === null || !suggestable.has(categoryId)) {
      continue;
    }
    const counts = countsByMerchant.get(description) ?? new Map<CategoryId, number>();
    counts.set(categoryId, (counts.get(categoryId) ?? 0) + 1);
    countsByMerchant.set(description, counts);
  }

  const suggestions = new Map<Merchant, CategoryId>();
  for (const [merchant, counts] of countsByMerchant) {
    let best: { categoryId: CategoryId; count: number } | undefined;
    for (const [categoryId, count] of counts) {
      if (best === undefined || count > best.count) {
        best = { categoryId, count };
      }
    }
    if (best !== undefined) {
      suggestions.set(merchant, best.categoryId);
    }
  }
  return suggestions;
}

export function acceptSuggestionChanges(
  transactions: readonly Pick<Transaction, "id" | "description" | "categoryId">[],
  suggestions: ReadonlyMap<Merchant, CategoryId>,
): RowChange<TransactionId, Transaction>[] {
  return transactions.flatMap((transaction) => {
    const suggestion = suggestions.get(transaction.description);
    return transaction.categoryId === null && suggestion !== undefined
      ? [
          {
            key: transaction.id,
            before: { categoryId: transaction.categoryId },
            after: { categoryId: suggestion },
          },
        ]
      : [];
  });
}
