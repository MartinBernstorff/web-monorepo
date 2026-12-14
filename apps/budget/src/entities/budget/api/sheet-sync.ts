import { createTransaction } from "@tanstack/react-db";
import { useSyncExternalStore } from "react";

import { SheetsApiError, SignedOutError, a1Range } from "../../../shared/api/index.ts";
import type { AccountChoice, SpreadsheetId } from "../../../shared/api/index.ts";
import type { SheetsClient } from "../../../shared/api/index.ts";
import { derivedBudgetChanges, inputsById } from "../model/derivation.ts";
import { AccountSchema } from "../model/schemas.ts";
import type { AccountId, Owner } from "../model/schemas.ts";
import type { BudgetCollections } from "./collections.ts";
import { readLedgers, transactionsFromLedgers } from "./ledger.ts";
import type { LedgerTab, LedgerTabsStore } from "./ledger.ts";
import { MONTHLY_TAB_TITLE, categoriesFromMonthlyRows } from "./monthly-tab.ts";
import {
  APP_TABLES,
  accountsTable,
  budgetLinesTable,
  categoriesTable,
  hasDataRows,
  inputsTable,
  jointTransfersTable,
  parseTableRows,
  scenariosTable,
} from "./sheet-tables.ts";
import type { SheetTable, SkippedRow } from "./sheet-tables.ts";
import { upsertSheetRows } from "./sheet-writes.ts";
import type { SheetConnection } from "./sheet-writes.ts";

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
  accountOwners: ReadonlyMap<AccountId, ReadonlySet<Owner>>,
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

async function recomputeStaleDerivedBudgets(collections: BudgetCollections, client: SheetsClient) {
  const changes = derivedBudgetChanges({
    categories: [...collections.categories.values()],
    lines: [...collections.budgetLines.values()],
    inputs: inputsById([...collections.inputs.values()]),
  });
  const corrected = changes.flatMap(({ key, after }) => {
    const category = collections.categories.get(key);
    return category === undefined ? [] : [{ ...category, ...after }];
  });
  if (corrected.length === 0) {
    return;
  }
  await upsertSheetRows(client, categoriesTable, corrected);
  await replaceCache(
    collections.categories,
    corrected,
    (category) => category.id,
    () => false,
    new Set(collections.categories.keys()),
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
  const [categoryRows, scenarioHeaders] = await Promise.all([
    client.readRows(a1Range(categoriesTable.title), "unformatted"),
    client.readRows(a1Range(scenariosTable.title, "1:1"), "unformatted"),
  ]);
  await Promise.all(
    [
      { table: categoriesTable, headers: categoryRows[0] },
      { table: scenariosTable, headers: scenarioHeaders[0] },
    ]
      .filter(({ table, headers }) =>
        table.headers.some((header, index) => headers?.[index] !== header),
      )
      .map(({ table }) =>
        client.updateRows([{ range: a1Range(table.title, "A1"), rows: [table.headers] }]),
      ),
  );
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
  const [skippedAccounts, skippedJointTransfers, skippedInputs, skippedLines, skippedScenarios] =
    await Promise.all([
      pullTable(client, accountsTable, collections.accounts),
      pullTable(client, jointTransfersTable, collections.jointTransfers),
      pullTable(client, inputsTable, collections.inputs),
      pullTable(client, budgetLinesTable, collections.budgetLines),
      pullTable(client, scenariosTable, collections.scenarios),
      replaceCache(
        collections.transactions,
        ledger.transactions,
        (transaction) => transaction.id,
        (a, b) => JSON.stringify(a) === JSON.stringify(b),
      ),
    ]);
  await recomputeStaleDerivedBudgets(collections, client);
  const skippedRows: SkippedRow[] = [
    ...skippedCategories,
    ...skippedAccounts,
    ...skippedJointTransfers,
    ...skippedInputs,
    ...skippedLines,
    ...skippedScenarios,
    ...ledger.skippedRows,
  ];
  return { skippedRows, unknownCategories: ledger.unknownCategories };
}

export type SyncIssues = Awaited<ReturnType<typeof syncWithSheet>>;

export type SheetSyncStatus =
  | { kind: "idle" }
  | { kind: "syncing" }
  | { kind: "synced"; issues: SyncIssues }
  | { kind: "signed-out" }
  | { kind: "no-access"; message: string }
  | { kind: "error"; message: string };

const NO_ACCESS_STATUSES = new Set([403, 404]);

function failedStatus(error: unknown): SheetSyncStatus {
  if (error instanceof SignedOutError) {
    return { kind: "signed-out" };
  }
  if (error instanceof SheetsApiError && NO_ACCESS_STATUSES.has(error.status)) {
    return { kind: "no-access", message: error.message };
  }
  return { kind: "error", message: error instanceof Error ? error.message : String(error) };
}

export function createSheetSync({
  spreadsheetId,
  collections,
  connection,
  account,
  ledgerTabs,
}: {
  spreadsheetId: SpreadsheetId;
  collections: BudgetCollections;
  connection: SheetConnection;
  account: { signIn: (choice: AccountChoice) => Promise<unknown>; signOut: () => Promise<void> };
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
      setStatus({ kind: "synced", issues: result });
    } catch (error) {
      setStatus(failedStatus(error));
    }
  };
  const signIn = async (choice: AccountChoice) => {
    try {
      await account.signIn(choice);
    } catch (error) {
      setStatus(failedStatus(error));
      return;
    }
    await syncNow();
  };
  return {
    spreadsheetId,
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
    signIn: () => signIn("same-account"),
    switchAccount: () => signIn("choose-account"),
    signOut: account.signOut,
    markSignedOut: () => {
      setStatus({ kind: "signed-out" });
    },
  };
}

export type SheetSync = ReturnType<typeof createSheetSync>;

export function useSheetSyncStatus(sync: SheetSync) {
  return useSyncExternalStore(sync.subscribe, sync.getStatus);
}
