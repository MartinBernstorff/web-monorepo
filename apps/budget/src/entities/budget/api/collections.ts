import { createCollection, localStorageCollectionOptions, useLiveQuery } from "@tanstack/react-db";
import type { StorageApi } from "@tanstack/react-db";
import { createContext, useContext } from "react";

import {
  AccountSchema,
  CategorySchema,
  JointTransferSchema,
  TransactionSchema,
} from "../model/schemas.ts";
import type { Account, Category, JointTransfer, Transaction } from "../model/schemas.ts";
import { createSampleData } from "./sample-data.ts";
import {
  ledgerWriteHandlers,
  renameCategoriesInLedgers,
  sheetWriteHandlers,
} from "./sheet-writes.ts";
import type { SheetConnection } from "./sheet-writes.ts";
import { ScenarioSchema } from "../model/scenario.ts";
import {
  accountsTable,
  categoriesTable,
  jointTransfersTable,
  scenariosTable,
} from "./sheet-tables.ts";

export function createBudgetCollections({
  storage = window.localStorage,
  storageKeyPrefix = "budget",
  sheet,
}: { storage?: StorageApi; storageKeyPrefix?: string; sheet?: SheetConnection } = {}) {
  const categories = createCollection(
    localStorageCollectionOptions({
      id: `${storageKeyPrefix}:categories`,
      storageKey: `${storageKeyPrefix}:categories`,
      storage,
      schema: CategorySchema,
      getKey: (category) => category.id,
      ...sheetWriteHandlers(
        sheet,
        categoriesTable,
        renameCategoriesInLedgers((id): Transaction[] =>
          [...transactions.values()].filter((transaction) => transaction.categoryId === id),
        ),
      ),
    }),
  );
  const transactions = createCollection(
    localStorageCollectionOptions({
      id: `${storageKeyPrefix}:ledger-transactions`,
      storageKey: `${storageKeyPrefix}:ledger-transactions`,
      storage,
      schema: TransactionSchema,
      getKey: (transaction) => transaction.id,
      ...ledgerWriteHandlers(sheet, (id) => categories.get(id)?.name),
    }),
  );
  return {
    categories,
    transactions,
    accounts: createCollection(
      localStorageCollectionOptions({
        id: `${storageKeyPrefix}:accounts`,
        storageKey: `${storageKeyPrefix}:accounts`,
        storage,
        schema: AccountSchema,
        getKey: (account) => account.id,
        ...sheetWriteHandlers(sheet, accountsTable),
      }),
    ),
    jointTransfers: createCollection(
      localStorageCollectionOptions({
        id: `${storageKeyPrefix}:jointTransfers`,
        storageKey: `${storageKeyPrefix}:jointTransfers`,
        storage,
        schema: JointTransferSchema,
        getKey: (transfer) => transfer.owner,
        ...sheetWriteHandlers(sheet, jointTransfersTable),
      }),
    ),
    scenarios: createCollection(
      localStorageCollectionOptions({
        id: `${storageKeyPrefix}:scenarios`,
        storageKey: `${storageKeyPrefix}:scenarios`,
        storage,
        schema: ScenarioSchema,
        getKey: (scenario) => scenario.id,
        ...sheetWriteHandlers(sheet, scenariosTable),
      }),
    ),
  };
}

export type BudgetCollections = ReturnType<typeof createBudgetCollections>;

type SeedData = {
  categories: Category[];
  accounts: Account[];
  transactions: Transaction[];
  jointTransfers?: JointTransfer[];
};

export async function seedSampleDataIfEmpty(
  collections: BudgetCollections,
  sample: SeedData = createSampleData(),
) {
  await Promise.all([
    collections.categories.preload(),
    collections.accounts.preload(),
    collections.transactions.preload(),
    collections.jointTransfers.preload(),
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
  if (collections.jointTransfers.size === 0 && sample.jointTransfers !== undefined) {
    collections.jointTransfers.insert(sample.jointTransfers);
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

export function useJointTransfers() {
  const { jointTransfers } = useBudgetCollections();
  return useLiveQuery({ query: (q) => q.from({ transfer: jointTransfers }) }).data;
}

export function useScenarios() {
  const { scenarios } = useBudgetCollections();
  return useLiveQuery({
    query: (q) => q.from({ scenario: scenarios }).orderBy(({ scenario }) => scenario.name),
  }).data;
}
