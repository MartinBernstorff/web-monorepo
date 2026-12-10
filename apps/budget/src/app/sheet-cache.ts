import type { SpreadsheetId } from "../shared/api/index.ts";

const SHEET_KEY_PREFIX = "budget-sheet:";
const LEDGER_TABS_SUFFIX = ":ledger-tabs";

export const sheetStorageKeyPrefix = (spreadsheetId: SpreadsheetId) =>
  `${SHEET_KEY_PREFIX}${spreadsheetId}`;

export const ledgerTabsStorageKey = (spreadsheetId: SpreadsheetId) =>
  `${sheetStorageKeyPrefix(spreadsheetId)}${LEDGER_TABS_SUFFIX}`;

export function clearSheetCaches(storage: Pick<Storage, "length" | "key" | "removeItem">) {
  const cacheKeys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(
    (key): key is string =>
      key !== null && key.startsWith(SHEET_KEY_PREFIX) && !key.endsWith(LEDGER_TABS_SUFFIX),
  );
  for (const key of cacheKeys) {
    storage.removeItem(key);
  }
}
