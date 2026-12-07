import { showActionToast } from "@web-monorepo/ui-lib";

import {
  createBudgetCollections,
  SheetChangedError,
  createLedgerTabsStore,
  createSheetConnection,
  createSheetSync,
  seedSampleDataIfEmpty,
} from "../entities/budget/index.ts";
import {
  SignedOutError,
  createGoogleSheetsClient,
  createGoogleTokenSource,
} from "../shared/api/index.ts";
import { configuredGoogleClientId, readDataSource } from "../shared/config/index.ts";

export async function createDataLayer() {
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
    const storageKeyPrefix = `budget-sheet:${source.spreadsheetId}`;
    const collections = createBudgetCollections({ storageKeyPrefix, sheet: connection });
    const sync = createSheetSync({
      collections,
      connection,
      signIn: tokens.signIn,
      ledgerTabs: createLedgerTabsStore(window.localStorage, `${storageKeyPrefix}:ledger-tabs`),
    });
    if (tokens.hasValidToken()) {
      void sync.syncNow();
    } else {
      sync.markSignedOut();
    }
    return { collections, sync };
  }
  const collections = createBudgetCollections();
  await seedSampleDataIfEmpty(collections);
  return { collections, sync: undefined };
}
