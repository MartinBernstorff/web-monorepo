import { showActionToast } from "@web-monorepo/ui-lib";

import {
  createBudgetCollections,
  SheetChangedError,
  createLedgerTabsStore,
  createSheetConnection,
  createSheetSync,
  openBudgetDatabase,
  seedSampleDataIfEmpty,
} from "../entities/budget/index.ts";
import {
  SignedOutError,
  createGoogleSheetsClient,
  createGoogleTokenSource,
} from "../shared/api/index.ts";
import { configuredGoogleClientId, readDataSource } from "../shared/config/index.ts";
import {
  SAMPLE_DATABASE_NAME,
  deleteSheetDatabases,
  ledgerTabsStorageKey,
  removeLocalStorageCaches,
  sheetDatabaseName,
} from "./sheet-cache.ts";

export async function createDataLayer() {
  removeLocalStorageCaches(window.localStorage);
  const source = readDataSource();
  if (source.kind === "sheet" && configuredGoogleClientId !== undefined) {
    const tokens = createGoogleTokenSource({ clientId: configuredGoogleClientId });
    const client = createGoogleSheetsClient({ spreadsheetId: source.spreadsheetId, tokens });
    const connection = createSheetConnection(client, (error) => {
      if (error instanceof SignedOutError) {
        sync.markSignedOut();
        showActionToast({
          title: "Signed out of Google, so the change was undone. Sign in to save.",
        });
        return;
      }
      if (error instanceof SheetChangedError) {
        showActionToast({
          title: "The sheet changed since the last sync, so the change was undone. Sync first.",
        });
        return;
      }
      const reason = error instanceof Error ? ` ${error.message}` : "";
      showActionToast({ title: `Couldn’t save to the sheet, so the change was undone.${reason}` });
    });
    const collections = createBudgetCollections({
      db: await openBudgetDatabase(sheetDatabaseName(source.spreadsheetId)),
      sheet: connection,
    });
    const sync = createSheetSync({
      spreadsheetId: source.spreadsheetId,
      collections,
      connection,
      account: {
        signIn: tokens.signIn,
        signOut: async () => {
          await tokens.signOut();
          await deleteSheetDatabases();
          window.location.reload();
        },
      },
      ledgerTabs: createLedgerTabsStore(
        window.localStorage,
        ledgerTabsStorageKey(source.spreadsheetId),
      ),
    });
    if (tokens.hasValidToken()) {
      void sync.syncNow();
    } else {
      sync.markSignedOut();
    }
    return { collections, sync };
  }
  const collections = createBudgetCollections({
    db: await openBudgetDatabase(SAMPLE_DATABASE_NAME),
  });
  await seedSampleDataIfEmpty(collections);
  return { collections, sync: undefined };
}
