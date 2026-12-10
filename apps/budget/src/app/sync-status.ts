import type { SheetSyncStatus } from "../entities/budget/index.ts";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function statusText(status: SheetSyncStatus) {
  switch (status.kind) {
    case "idle": {
      return "Showing the cached copy.";
    }
    case "signed-out": {
      return "Signed out — sign in with Google to sync and save edits. Showing the cached copy.";
    }
    case "syncing": {
      return "Syncing with the sheet…";
    }
    case "synced": {
      const { skippedRows, unknownCategories } = status.issues;
      const unknownCategoryRows = unknownCategories.reduce(
        (sum, category) => sum + category.rows,
        0,
      );
      const problems = [
        skippedRows.length === 0
          ? undefined
          : `${plural(skippedRows.length, "sheet row", "sheet rows")} couldn’t be read and were skipped.`,
        unknownCategoryRows === 0
          ? undefined
          : `${plural(unknownCategoryRows, "ledger row has", "ledger rows have")} a category the app doesn’t know, shown as uncategorized.`,
      ].filter((problem) => problem !== undefined);
      return problems.length === 0 ? "Synced with the sheet." : `Synced. ${problems.join(" ")}`;
    }
    case "no-access": {
      return "This Google account can’t open the sheet. Showing the cached copy.";
    }
    case "error": {
      return `Sync failed: ${status.message}`;
    }
  }
}
