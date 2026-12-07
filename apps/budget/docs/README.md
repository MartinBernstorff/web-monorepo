# budget

Household budget app. Start it with `moon run budget:dev`. `prototype.html` is the HTML prototype it is built from.

## Data

- Domain schemas (zod, branded) live in `src/entities/budget/model/schemas.ts`.
- All TanStack DB collections are created in `src/entities/budget/api/collections.ts` (`createBudgetCollections`). Pages read them through `useCategories` / `useAccounts` / `useTransactions` and never create collections themselves, so the data source can change in one place.
- Collections are localStorage-backed. There are two data sources, chosen in the sidebar:
  - **Sample data** (default): on first load `seedSampleDataIfEmpty` fills the collections with deterministic sample data (`api/sample-data.ts`). Clear the `budget:*` localStorage keys to reseed.
  - **Google Sheet**: the localStorage cache syncs with the user's sheet. See [google-sheets.md](google-sheets.md) for setup and behavior.
- Amounts are integer DKK. Positive is money out, negative is money in.

## Undo

Every mutation goes through `runUndoable` (`src/shared/lib/undo.ts`): it applies the change and shows a toast whose Undo button (hotkey Z) reverts it. Row edits use `runUndoableRowChanges` with `RowChange` before/after patches.

## Hotkeys

1–4 switch views, P cycles the scope (Martin, Vibeke, Joint (all)), `/` focuses search on Transactions, Z undoes the last change.
