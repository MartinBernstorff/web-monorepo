import { createTransaction } from "@tanstack/react-db";
import { useSyncExternalStore } from "react";

import { SignedOutError, a1Range } from "../../../shared/api/index.ts";
import type { SheetsClient, SheetTitle } from "../../../shared/api/index.ts";
import { AccountSchema } from "../model/schemas.ts";
import type { AccountId, CategoryId, Transaction, TransferringOwner } from "../model/schemas.ts";
import type { BudgetCollections } from "./collections.ts";
import { ledgerCategoryUpdates, readLedgers, transactionsFromLedgers } from "./ledger.ts";
import type { LedgerTab, LedgerTabsStore } from "./ledger.ts";
import { MONTHLY_TAB_TITLE, categoriesFromMonthlyRows } from "./monthly-tab.ts";
import {
  APP_TABLES,
  accountsTable,
  categoriesTable,
  hasDataRows,
  jointTransfersTable,
  parseTableRows,
} from "./sheet-tables.ts";
import type { SheetTable } from "./sheet-tables.ts";

export type SheetConnection = {
  client: SheetsClient;
  run: <T>(task: () => Promise<T>) => Promise<T>;
  onWriteError: (error: unknown) => void;
};

export function createSheetConnection(
  client: SheetsClient,
  onWriteError: (error: unknown) => void = () => {},
): SheetConnection {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    client,
    onWriteError,
    run: (task) => {
      const result = tail.then(task);
      tail = result.catch(() => {});
      return result;
    },
  };
}

async function readKeyRowIndexes(client: SheetsClient, title: SheetTitle) {
  const keyColumn = await client.readRows(a1Range(title, "A:A"), "unformatted");
  const indexes = new Map<string, number>();
  keyColumn.forEach((cells, index) => {
    const key = cells[0]?.trim() ?? "";
    if (index > 0 && key !== "" && !indexes.has(key)) {
      indexes.set(key, index);
    }
  });
  return indexes;
}

export async function upsertSheetRows<Row, Key extends string>(
  client: SheetsClient,
  table: SheetTable<Row, Key>,
  rows: readonly Row[],
) {
  const indexes = await readKeyRowIndexes(client, table.title);
  const appends = rows.filter((row) => !indexes.has(table.getKey(row)));
  const updates = rows.flatMap((row) => {
    const index = indexes.get(table.getKey(row));
    return index === undefined
      ? []
      : [{ range: a1Range(table.title, `A${index + 1}`), rows: [table.toCells(row)] }];
  });
  await client.updateRows(updates);
  await client.appendRows(
    a1Range(table.title, "A1"),
    appends.map((row) => table.toCells(row)),
  );
}

export async function deleteSheetRows<Row, Key extends string>(
  client: SheetsClient,
  table: SheetTable<Row, Key>,
  keys: readonly Key[],
) {
  const tab = (await client.listTabs()).find((candidate) => candidate.title === table.title);
  if (tab === undefined) {
    return;
  }
  const indexes = await readKeyRowIndexes(client, table.title);
  await client.deleteRows(
    tab.sheetId,
    keys.flatMap((key) => {
      const index = indexes.get(key);
      return index === undefined ? [] : [index];
    }),
  );
}

function writeThrough(connection: SheetConnection) {
  return (task: () => Promise<void>) =>
    connection.run(task).catch((error: unknown) => {
      connection.onWriteError(error);
      throw error;
    });
}

const ledgerRowsAreReadOnly = () =>
  Promise.reject(new Error("Transactions come from the ledger tabs. Add or delete them there."));

export function ledgerWriteHandlers(
  connection: SheetConnection | undefined,
  categoryName: (id: CategoryId) => string | undefined,
) {
  if (connection === undefined) {
    return {};
  }
  const write = writeThrough(connection);
  return {
    onInsert: ledgerRowsAreReadOnly,
    onDelete: ledgerRowsAreReadOnly,
    onUpdate: ({
      transaction,
    }: {
      transaction: { mutations: readonly { original: Transaction; modified: Transaction }[] };
    }) =>
      write(async () => {
        const updates = await Promise.all(
          transaction.mutations
            .filter(({ original, modified }) => original.categoryId !== modified.categoryId)
            .map(({ original, modified }) => {
              const name = modified.categoryId === null ? "" : categoryName(modified.categoryId);
              if (name === undefined) {
                throw new Error("That category no longer exists. Sync first.");
              }
              return ledgerCategoryUpdates(connection.client, original, name);
            }),
        );
        await connection.client.updateRows(updates.flat());
      }),
  };
}

export function sheetWriteHandlers<Row, Key extends string>(
  connection: SheetConnection | undefined,
  table: SheetTable<Row, Key>,
) {
  if (connection === undefined) {
    return {};
  }
  const write = writeThrough(connection);
  const upsert = ({ transaction }: { transaction: { mutations: readonly { modified: Row }[] } }) =>
    write(() =>
      upsertSheetRows(
        connection.client,
        table,
        transaction.mutations.map((mutation) => mutation.modified),
      ),
    );
  return {
    onInsert: upsert,
    onUpdate: upsert,
    onDelete: ({ transaction }: { transaction: { mutations: readonly { original: Row }[] } }) =>
      write(() =>
        deleteSheetRows(
          connection.client,
          table,
          transaction.mutations.map((mutation) => table.getKey(mutation.original)),
        ),
      ),
  };
}

type CachedCollection<Row, Key extends string, Draft extends object> = {
  preload: () => Promise<void>;
  get: (key: Key) => Row | undefined;
  keys: () => IterableIterator<Key>;
  insert: (rows: Row[]) => unknown;
  update: (keys: Key[], callback: (drafts: Draft[]) => void) => unknown;
  delete: (keys: Key[]) => unknown;
  utils: {
    acceptMutations: (transaction: {
      mutations: Parameters<
        BudgetCollections["categories"]["utils"]["acceptMutations"]
      >[0]["mutations"];
    }) => Promise<void>;
  };
};

async function replaceCache<Row extends object, Key extends string, Draft extends object>(
  collection: CachedCollection<Row, Key, Draft>,
  rows: readonly Row[],
  getKey: (row: Row) => Key,
  sameRow: (a: Row, b: Row) => boolean,
  remoteKeys: ReadonlySet<string> = new Set(rows.map((row) => getKey(row))),
) {
  const inserts = rows.filter((row) => collection.get(getKey(row)) === undefined);
  const updates = rows.filter((row) => {
    const cached = collection.get(getKey(row));
    return cached !== undefined && !sameRow(cached, row);
  });
  const deletes = [...collection.keys()].filter((key) => !remoteKeys.has(key));
  if (inserts.length + updates.length + deletes.length === 0) {
    return;
  }
  const transaction = createTransaction({
    mutationFn: ({ transaction: pending }) => collection.utils.acceptMutations(pending),
  });
  transaction.mutate(() => {
    if (inserts.length > 0) {
      collection.insert(inserts);
    }
    if (updates.length > 0) {
      collection.update(
        updates.map((row) => getKey(row)),
        (drafts) => {
          drafts.forEach((draft, index) => {
            Object.assign(draft, updates[index]);
          });
        },
      );
    }
    if (deletes.length > 0) {
      collection.delete(deletes);
    }
  });
  await transaction.when("settled");
}

async function pullTable<Row extends object, Key extends string, Draft extends object>(
  client: SheetsClient,
  table: SheetTable<Row, Key>,
  collection: CachedCollection<Row, Key, Draft>,
) {
  const [{ rows, keys: remoteKeys, skipped }] = await Promise.all([
    client
      .readRows(a1Range(table.title), "unformatted")
      .then((cells) => parseTableRows(table, cells)),
    collection.preload(),
  ]);
  await replaceCache(
    collection,
    rows,
    table.getKey,
    (a, b) => JSON.stringify(table.toCells(a)) === JSON.stringify(table.toCells(b)),
    remoteKeys,
  );
  return skipped;
}

async function appendMissingAccounts(
  client: SheetsClient,
  accountOwners: ReadonlyMap<AccountId, ReadonlySet<TransferringOwner>>,
) {
  const existing = parseTableRows(
    accountsTable,
    await client.readRows(a1Range(accountsTable.title, "A:A"), "unformatted"),
  ).keys;
  const missing = [...accountOwners].filter(([id]) => !existing.has(id));
  await client.appendRows(
    a1Range(accountsTable.title, "A1"),
    missing.map(([id, owners]) =>
      accountsTable.toCells(
        AccountSchema.parse({
          id,
          name: id,
          owner: owners.size === 1 ? [...owners][0] : "joint",
          kind: "liquid",
          balance: 0,
        }),
      ),
    ),
  );
}

export async function syncWithSheet(
  collections: BudgetCollections,
  client: SheetsClient,
  ledgerTabs: readonly LedgerTab[],
) {
  const titles = new Set((await client.listTabs()).map((tab) => tab.title));
  await Promise.all(
    APP_TABLES.filter((table) => !titles.has(table.title)).map(async (table) => {
      await client.addTab(table.title);
      await client.updateRows([{ range: a1Range(table.title, "A1"), rows: [table.headers] }]);
    }),
  );
  const categoryRows = await client.readRows(a1Range(categoriesTable.title), "unformatted");
  if (!hasDataRows(categoryRows) && titles.has(MONTHLY_TAB_TITLE)) {
    const monthly = await client.readRows(a1Range(MONTHLY_TAB_TITLE), "formatted");
    await client.appendRows(
      a1Range(categoriesTable.title, "A1"),
      categoriesFromMonthlyRows(monthly).map((row) => categoriesTable.toCells(row)),
    );
  }
  const [skippedCategories, ledgers] = await Promise.all([
    pullTable(client, categoriesTable, collections.categories),
    readLedgers(client, ledgerTabs),
    collections.transactions.preload(),
  ]);
  const ledger = transactionsFromLedgers({
    ledgers,
    categories: [...collections.categories.values()],
  });
  await appendMissingAccounts(client, ledger.accountOwners);
  const skipped = await Promise.all([
    pullTable(client, accountsTable, collections.accounts),
    pullTable(client, jointTransfersTable, collections.jointTransfers),
    replaceCache(
      collections.transactions,
      ledger.transactions,
      (transaction) => transaction.id,
      (a, b) => JSON.stringify(a) === JSON.stringify(b),
    ).then(() => ledger.skippedRows),
  ]);
  return {
    skippedRows: skipped.reduce((sum, count) => sum + count, skippedCategories),
    unknownCategoryRows: ledger.unknownCategoryRows,
  };
}

export type SheetSyncStatus =
  | { kind: "idle" }
  | { kind: "syncing" }
  | { kind: "synced"; skippedRows: number; unknownCategoryRows: number }
  | { kind: "signed-out" }
  | { kind: "error"; message: string };

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function createSheetSync({
  collections,
  connection,
  signIn,
  ledgerTabs,
}: {
  collections: BudgetCollections;
  connection: SheetConnection;
  signIn: () => Promise<unknown>;
  ledgerTabs: LedgerTabsStore;
}) {
  let status: SheetSyncStatus = { kind: "idle" };
  const listeners = new Set<() => void>();
  const setStatus = (next: SheetSyncStatus) => {
    status = next;
    listeners.forEach((listener) => {
      listener();
    });
  };
  const syncNow = async () => {
    setStatus({ kind: "syncing" });
    try {
      const result = await connection.run(() =>
        syncWithSheet(collections, connection.client, ledgerTabs.read()),
      );
      setStatus({ kind: "synced", ...result });
    } catch (error) {
      setStatus(
        error instanceof SignedOutError
          ? { kind: "signed-out" }
          : { kind: "error", message: errorMessage(error) },
      );
    }
  };
  return {
    getStatus: () => status,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    syncNow,
    getLedgerTabs: ledgerTabs.read,
    setLedgerTabs: async (tabs: readonly LedgerTab[]) => {
      ledgerTabs.write(tabs);
      await syncNow();
    },
    listCandidateTabs: async () => {
      const appTitles = new Set<string>([
        ...APP_TABLES.map((table) => table.title),
        MONTHLY_TAB_TITLE,
      ]);
      const tabs = await connection.run(() => connection.client.listTabs());
      return tabs.map((tab) => tab.title).filter((title) => !appTitles.has(title));
    },
    signIn: async () => {
      try {
        await signIn();
      } catch (error) {
        setStatus({ kind: "error", message: errorMessage(error) });
        return;
      }
      await syncNow();
    },
    markSignedOut: () => {
      setStatus({ kind: "signed-out" });
    },
  };
}

export type SheetSync = ReturnType<typeof createSheetSync>;

export function useSheetSyncStatus(sync: SheetSync) {
  return useSyncExternalStore(sync.subscribe, sync.getStatus);
}
