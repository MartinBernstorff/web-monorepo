import { createCollection, localStorageCollectionOptions, useLiveQuery } from "@tanstack/react-db";
import type { StorageApi } from "@tanstack/react-db";
import { createContext, useContext } from "react";

import { AccountSchema, CategorySchema, TransactionSchema } from "../model/schemas.ts";
import { createSampleData } from "./sample-data.ts";

export function createBudgetCollections({
  storage = window.localStorage,
  storageKeyPrefix = "budget",
}: { storage?: StorageApi; storageKeyPrefix?: string } = {}) {
  return {
    categories: createCollection(
      localStorageCollectionOptions({
        id: `${storageKeyPrefix}:categories`,
        storageKey: `${storageKeyPrefix}:categories`,
        storage,
        schema: CategorySchema,
        getKey: (category) => category.id,
      }),
    ),
    accounts: createCollection(
      localStorageCollectionOptions({
        id: `${storageKeyPrefix}:accounts`,
        storageKey: `${storageKeyPrefix}:accounts`,
        storage,
        schema: AccountSchema,
        getKey: (account) => account.id,
      }),
    ),
    transactions: createCollection(
      localStorageCollectionOptions({
        id: `${storageKeyPrefix}:transactions`,
        storageKey: `${storageKeyPrefix}:transactions`,
        storage,
        schema: TransactionSchema,
        getKey: (transaction) => transaction.id,
      }),
    ),
  };
}

export type BudgetCollections = ReturnType<typeof createBudgetCollections>;

export async function seedSampleDataIfEmpty(
  collections: BudgetCollections,
  sample: ReturnType<typeof createSampleData> = createSampleData(),
) {
  await Promise.all([
    collections.categories.preload(),
    collections.accounts.preload(),
    collections.transactions.preload(),
  ]);
  if (collections.categories.size === 0) {
    collections.categories.insert(sample.categories);
  }
  if (collections.accounts.size === 0) {
    collections.accounts.insert(sample.accounts);
  }
  if (collections.transactions.size === 0) {
    collections.transactions.insert(sample.transactions);
  }
}

const BudgetCollectionsContext = createContext<BudgetCollections | null>(null);

export const BudgetCollectionsProvider = BudgetCollectionsContext.Provider;

export function useBudgetCollections() {
  const collections = useContext(BudgetCollectionsContext);
  if (collections === null) {
    throw new Error("useBudgetCollections must be used inside BudgetCollectionsProvider");
  }
  return collections;
}

export function useCategories() {
  const { categories } = useBudgetCollections();
  return useLiveQuery({
    query: (q) => q.from({ category: categories }).orderBy(({ category }) => category.sheetOrder),
  }).data;
}

export function useAccounts() {
  const { accounts } = useBudgetCollections();
  return useLiveQuery({ query: (q) => q.from({ account: accounts }) }).data;
}

export function useTransactions() {
  const { transactions } = useBudgetCollections();
  return useLiveQuery({
    query: (q) =>
      q
        .from({ transaction: transactions })
        .orderBy(({ transaction }) => transaction.date, "desc")
        .orderBy(({ transaction }) => transaction.id, "desc"),
  }).data;
}
