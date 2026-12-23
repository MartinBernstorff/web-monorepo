import { deleteDatabase } from "@tanstack/react-db";

import { BudgetDatabaseNameSchema } from "../entities/budget/index.ts";
import type { SpreadsheetId } from "../shared/api/index.ts";

const SHEET_KEY_PREFIX = "budget-sheet:";
const LEDGER_TABS_SUFFIX = ":ledger-tabs";
const LEGACY_SAMPLE_KEYS = new Set(
  [
    "categories",
    "ledger-transactions",
    "accounts",
    "jointTransfers",
    "inputs",
    "budgetLines",
    "scenarios",
  ].map((collection) => `budget:${collection}`),
);

export const SAMPLE_DATABASE_NAME = BudgetDatabaseNameSchema.parse("budget-sample");

export const sheetDatabaseName = (spreadsheetId: SpreadsheetId) =>
  BudgetDatabaseNameSchema.parse(`${SHEET_KEY_PREFIX}${spreadsheetId}`);

export const ledgerTabsStorageKey = (spreadsheetId: SpreadsheetId) =>
  `${SHEET_KEY_PREFIX}${spreadsheetId}${LEDGER_TABS_SUFFIX}`;

export function removeLocalStorageCaches(storage: Pick<Storage, "length" | "key" | "removeItem">) {
  const cacheKeys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(
    (key): key is string =>
      key !== null &&
      (LEGACY_SAMPLE_KEYS.has(key) ||
        (key.startsWith(SHEET_KEY_PREFIX) && !key.endsWith(LEDGER_TABS_SUFFIX))),
  );
  for (const key of cacheKeys) {
    storage.removeItem(key);
  }
}

export async function deleteSheetDatabases(idbFactory: IDBFactory = window.indexedDB) {
  const databases = await idbFactory.databases();
  await Promise.all(
    databases.flatMap(({ name }) =>
      name?.startsWith(SHEET_KEY_PREFIX) === true ? [deleteDatabase(name, idbFactory)] : [],
    ),
  );
}
