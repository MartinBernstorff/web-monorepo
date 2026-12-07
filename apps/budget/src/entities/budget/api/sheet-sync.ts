import { createTransaction } from "@tanstack/react-db";
import { useSyncExternalStore } from "react";

import { a1Range } from "../../../shared/api/index.ts";
import type { SheetsClient, SheetTitle } from "../../../shared/api/index.ts";
import type { BudgetCollections } from "./collections.ts";
import { MONTHLY_TAB_TITLE, categoriesFromMonthlyRows } from "./monthly-tab.ts";
import {
  APP_TABLES,
  accountsTable,
  categoriesTable,
  jointTransfersTable,
  parseTableRows,
  transactionsTable,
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

export function sheetWriteHandlers<Row, Key extends string>(
  connection: SheetConnection | undefined,
  table: SheetTable<Row, Key>,
) {
  if (connection === undefined) {
    return {};
  }
  const write = (task: () => Promise<void>) =>
    connection.run(task).catch((error: unknown) => {
      connection.onWriteError(error);
      throw error;
    });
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

async function pullTable<Row extends object, Key extends string, Draft extends object>(
  client: SheetsClient,
  table: SheetTable<Row, Key>,
  collection: CachedCollection<Row, Key, Draft>,
) {
  const [{ rows, skipped }] = await Promise.all([
    client
      .readRows(a1Range(table.title), "unformatted")
      .then((cells) => parseTableRows(table, cells)),
    collection.preload(),
  ]);
  const remoteKeys = new Set(rows.map((row) => table.getKey(row)));
  const sameCells = (a: Row, b: Row) =>
    JSON.stringify(table.toCells(a)) === JSON.stringify(table.toCells(b));
  const inserts = rows.filter((row) => collection.get(table.getKey(row)) === undefined);
  const updates = rows.filter((row) => {
    const cached = collection.get(table.getKey(row));
    return cached !== undefined && !sameCells(cached, row);
  });
  const deletes = [...collection.keys()].filter((key) => !remoteKeys.has(key));
  if (inserts.length + updates.length + deletes.length > 0) {
    const transaction = createTransaction({
      mutationFn: ({ transaction: pending }) => collection.utils.acceptMutations(pending),
    });
    transaction.mutate(() => {
      if (inserts.length > 0) {
        collection.insert(inserts);
      }
      if (updates.length > 0) {
        collection.update(
          updates.map((row) => table.getKey(row)),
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
  return skipped;
}

export async function syncWithSheet(collections: BudgetCollections, client: SheetsClient) {
  const titles = new Set((await client.listTabs()).map((tab) => tab.title));
  await Promise.all(
    APP_TABLES.filter((table) => !titles.has(table.title)).map(async (table) => {
      await client.addTab(table.title);
      await client.updateRows([{ range: a1Range(table.title, "A1"), rows: [table.headers] }]);
    }),
  );
  const categoryRows = await client.readRows(a1Range(categoriesTable.title), "unformatted");
  if (
    parseTableRows(categoriesTable, categoryRows).rows.length === 0 &&
    titles.has(MONTHLY_TAB_TITLE)
  ) {
    const monthly = await client.readRows(a1Range(MONTHLY_TAB_TITLE), "formatted");
    await client.appendRows(
      a1Range(categoriesTable.title, "A1"),
      categoriesFromMonthlyRows(monthly).map((row) => categoriesTable.toCells(row)),
    );
  }
  const skipped = await Promise.all([
    pullTable(client, categoriesTable, collections.categories),
    pullTable(client, accountsTable, collections.accounts),
    pullTable(client, transactionsTable, collections.transactions),
    pullTable(client, jointTransfersTable, collections.jointTransfers),
  ]);
  return { skippedRows: skipped.reduce((sum, count) => sum + count, 0) };
}

export type SheetSyncStatus =
  | { kind: "idle" }
  | { kind: "syncing" }
  | { kind: "synced"; skippedRows: number }
  | { kind: "error"; message: string };

export function createSheetSync({
  collections,
  connection,
}: {
  collections: BudgetCollections;
  connection: SheetConnection;
}) {
  let status: SheetSyncStatus = { kind: "idle" };
  const listeners = new Set<() => void>();
  const setStatus = (next: SheetSyncStatus) => {
    status = next;
    listeners.forEach((listener) => {
      listener();
    });
  };
  return {
    getStatus: () => status,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    syncNow: async () => {
      setStatus({ kind: "syncing" });
      try {
        const result = await connection.run(() => syncWithSheet(collections, connection.client));
        setStatus({ kind: "synced", skippedRows: result.skippedRows });
      } catch (error) {
        setStatus({
          kind: "error",
          message: error instanceof Error ? error.message : String(error),
        });
      }
    },
  };
}

export type SheetSync = ReturnType<typeof createSheetSync>;

export function useSheetSyncStatus(sync: SheetSync) {
  return useSyncExternalStore(sync.subscribe, sync.getStatus);
}
