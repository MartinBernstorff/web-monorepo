import { expect, onTestFinished, test } from "vitest";

import { SpreadsheetIdSchema } from "../shared/api/index.ts";
import { clearSheetCaches, ledgerTabsStorageKey, sheetStorageKeyPrefix } from "./sheet-cache.ts";

test("clearing sheet caches removes every sheet's data but keeps ledger tab choices and other settings", () => {
  onTestFinished(() => {
    window.localStorage.clear();
  });
  const first = SpreadsheetIdSchema.parse("first");
  const second = SpreadsheetIdSchema.parse("second");
  window.localStorage.setItem(`${sheetStorageKeyPrefix(first)}:categories`, "[]");
  window.localStorage.setItem(`${sheetStorageKeyPrefix(second)}:ledger-transactions`, "[]");
  window.localStorage.setItem(ledgerTabsStorageKey(first), "[]");
  window.localStorage.setItem("budget:data-source", "{}");
  window.localStorage.setItem("budget:categories", "[]");

  clearSheetCaches(window.localStorage);

  expect(Object.keys(window.localStorage).toSorted()).toEqual([
    "budget-sheet:first:ledger-tabs",
    "budget:categories",
    "budget:data-source",
  ]);
});
