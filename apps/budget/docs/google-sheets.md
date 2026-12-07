# Google Sheets sync

The app can read and write a Google Sheet instead of sample data. It runs entirely in the browser: Google Identity Services gives it an OAuth access token, and it calls the Sheets REST API directly. There is no backend and no secret. The OAuth client ID is public by design.

## One-time setup

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project (or pick one).
2. Enable the **Google Sheets API** (APIs & Services → Library).
3. Configure the **OAuth consent screen** (Google Auth platform → Branding / Audience):
   - User type **External**, publishing status **Testing** is enough.
   - Add your own Google account (and anyone else who will sign in) as **test users**.
   - Add the scope `https://www.googleapis.com/auth/spreadsheets`. The app asks for this scope only. The narrower `drive.file` scope does not work here, because the budget sheet was not created by the app.
4. Create an **OAuth client ID** (Credentials → Create credentials → OAuth client ID):
   - Application type **Web application**.
   - **Authorized JavaScript origins**: every origin the app is served from, e.g. `http://localhost:5173` for `moon run budget:dev` and the production origin. No redirect URIs are needed (the token flow uses a popup).
5. Copy the client ID (`…apps.googleusercontent.com`).

## Configuration

Vite reads `VITE_*` variables from `apps/budget/.env.local` (gitignored). Copy `.env.example`:

```sh
cp apps/budget/.env.example apps/budget/.env.local
```

| Variable                     | Required | Meaning                                                                                                                                      |
| ---------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_GOOGLE_CLIENT_ID`      | yes      | OAuth client ID from step 5. Without it, the app only offers sample data.                                                                    |
| `VITE_GOOGLE_SPREADSHEET_ID` | no       | Prefills the spreadsheet field. The ID is the part between `/d/` and `/edit` in the sheet's URL. You can also paste the full URL in the app. |

For a production build, set the same variables in the build environment.

## Connecting

In the sidebar's data source section, paste the sheet URL or ID and press **Connect sheet** (G). The app reloads in sheet mode. **Sign in with Google** (R) opens the Google popup and syncs; once signed in, the same button is **Sync now** (R). **Use sample data** (Shift+G) switches back; the sheet cache is kept.

The access token lasts about an hour and is kept in `sessionStorage`. After it expires, the app shows "Signed out" and keeps showing the cached data. Edits made while signed out are undone right away (the browser blocks a sign-in popup that isn't triggered by a click), so sign in again first.

## What the app does to the sheet

- It owns four tabs and creates them with a header row if they are missing: `App: Transactions`, `App: Accounts` (bank accounts, the home's value as an `asset`, loans as `debt`), `App: Categories` and `App: Joint transfers`. Column A is each row's key. Do not reorder the columns; adding rows by hand is fine.
- Net worth history is derived from the current `balance`. A liquid account adds back its own transactions. An asset with `savingsFromAccountId` subtracts saving-type transactions on that account. A debt with `paydownCategoryId` subtracts transactions in that category. Any other account stays flat.
- When `App: Categories` has no data rows, it is seeded from the `Monthly` tab: category name (column A), budget (column D, written to Martin's budget) and parent group (column E). Type is guessed from the parent group and sign, and horizon defaults to 1 month; fix both in the budget view. The app never writes the `Monthly` tab.
- Rows that don't parse (e.g. an unknown owner) are skipped and counted in the sync status; they are left untouched in the sheet, and their last good copy stays in the cache. A repeated key counts as skipped too: the first row with that key wins, and it is also the row edits are written to.
- Dates may be text (`2026-12-06`) or real date cells.

## How syncing works

- Every collection is cached in `localStorage` per spreadsheet (`budget-sheet:<id>:*`). The UI renders the cache immediately on load.
- A sync pulls each app tab and makes the cache match it: new rows are added, changed rows updated, rows missing from the sheet removed. It runs on load when a valid token exists and when you press Sync now.
- Edits are optimistic: they show immediately, then the row is written to the sheet (found by its key, appended if missing). If the write fails, the edit is rolled back, the cache is left unchanged and a toast explains why. Writes go to the sheet one at a time, in order.
- Code: `src/entities/budget/api/sheet-sync.ts` (sync), `sheet-tables.ts` (row ↔ domain mapping), `monthly-tab.ts` (seeding), `src/shared/api/google/` (REST client, token, and a fake client for tests).
