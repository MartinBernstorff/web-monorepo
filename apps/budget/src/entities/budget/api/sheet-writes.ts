import { a1Range } from "../../../shared/api/index.ts";
import type { SheetsClient, SheetTitle } from "../../../shared/api/index.ts";
import type { Category, CategoryId, Transaction } from "../model/schemas.ts";
import { ledgerCellUpdates } from "./ledger.ts";
import type { LedgerCellValues } from "./ledger.ts";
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
          transaction.mutations.map(({ original, modified }) => {
            const values: LedgerCellValues = {};
            if (original.categoryId !== modified.categoryId) {
              const name = modified.categoryId === null ? "" : categoryName(modified.categoryId);
              if (name === undefined) {
                throw new Error("That category no longer exists. Sync first.");
              }
              values.category = name;
            }
            if (original.note !== modified.note) {
              values.note = modified.note;
            }
            return Object.keys(values).length === 0
              ? []
              : ledgerCellUpdates(connection.client, original, values);
          }),
        );
        await connection.client.updateRows(updates.flat(2));
      }),
  };
}

type RowMutations<Row> = readonly { original: Row; modified: Row }[];

export function renameCategoriesInLedgers(
  transactionsIn: (id: CategoryId) => readonly Transaction[],
) {
  return async (client: SheetsClient, mutations: RowMutations<Category>) => {
    const updates = await Promise.all(
      mutations
        .filter(({ original, modified }) => original.name !== modified.name)
        .flatMap(({ modified }) =>
          transactionsIn(modified.id).map((transaction) =>
            ledgerCellUpdates(client, transaction, { category: modified.name }),
          ),
        ),
    );
    await client.updateRows(updates.flat(2));
  };
}

export function sheetWriteHandlers<Row, Key extends string>(
  connection: SheetConnection | undefined,
  table: SheetTable<Row, Key>,
  beforeUpdate: (client: SheetsClient, mutations: RowMutations<Row>) => Promise<void> = () =>
    Promise.resolve(),
) {
  if (connection === undefined) {
    return {};
  }
  const write = writeThrough(connection);
  const upsert = (mutations: readonly { modified: Row }[]) =>
    upsertSheetRows(
      connection.client,
      table,
      mutations.map((mutation) => mutation.modified),
    );
  return {
    onInsert: ({ transaction }: { transaction: { mutations: readonly { modified: Row }[] } }) =>
      write(() => upsert(transaction.mutations)),
    onUpdate: ({ transaction }: { transaction: { mutations: RowMutations<Row> } }) =>
      write(async () => {
        await beforeUpdate(connection.client, transaction.mutations);
        await upsert(transaction.mutations);
      }),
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
