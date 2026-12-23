import { IDBFactory } from "fake-indexeddb";
import { expect, onTestFinished, test } from "vitest";

import { openBudgetDatabase } from "../entities/budget/index.ts";
import { SpreadsheetIdSchema } from "../shared/api/index.ts";
import {
  SAMPLE_DATABASE_NAME,
  deleteSheetDatabases,
  ledgerTabsStorageKey,
  removeLocalStorageCaches,
  sheetDatabaseName,
} from "./sheet-cache.ts";

test("removing local storage caches keeps ledger tab choices and other settings", () => {
  onTestFinished(() => {
    window.localStorage.clear();
  });
  const first = SpreadsheetIdSchema.parse("first");
  window.localStorage.setItem("budget-sheet:first:categories", "[]");
  window.localStorage.setItem("budget-sheet:second:ledger-transactions", "[]");
  window.localStorage.setItem(ledgerTabsStorageKey(first), "[]");
  window.localStorage.setItem("budget:data-source", "{}");
  window.localStorage.setItem("budget:categories", "[]");
  window.localStorage.setItem("budget:ledger-transactions", "[]");

  removeLocalStorageCaches(window.localStorage);

  expect(Object.keys(window.localStorage).toSorted()).toEqual([
    "budget-sheet:first:ledger-tabs",
    "budget:data-source",
  ]);
});

test("deleting sheet databases removes every sheet's cache but keeps the sample data", async () => {
  const idbFactory = new IDBFactory();
  await Promise.all([
    openBudgetDatabase(sheetDatabaseName(SpreadsheetIdSchema.parse("first")), idbFactory),
    openBudgetDatabase(sheetDatabaseName(SpreadsheetIdSchema.parse("second")), idbFactory),
    openBudgetDatabase(SAMPLE_DATABASE_NAME, idbFactory),
  ]);

  await deleteSheetDatabases(idbFactory);

  const remaining = await idbFactory.databases();
  expect(remaining.map(({ name }) => name)).toEqual([SAMPLE_DATABASE_NAME]);
});
