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

Press **Settings** (,) in the sidebar, paste the sheet URL or ID and press **Connect sheet** (G). The app reloads in sheet mode. **Sign in with Google** (R) in the sidebar opens the Google popup and syncs; once signed in, the same button is **Sync now** (R).

Then pick the ledger tabs: mark each tab that holds transactions as Martin's, Vibeke's or the joint ledger, and press **Save and sync** (Mod+Enter). While none are picked, the picker opens after every sync; tabs named `Ledger`, `vledger` and `sledger` start out as Martin's, Vibeke's and the joint ledger. Change the choice later from **Settings** → **Ledger tabs** (L). The choice is stored in this browser, per spreadsheet. Until you pick at least one ledger tab, there are no transactions.

Settings also has:

- **Switch Google account** (W): opens Google's account chooser. Signing in again without it silently reuses the last account.
- **Sign out** (Shift+Q): revokes the token and deletes the cached copy of every connected sheet from this browser. Ledger tab choices are kept. The sheets themselves are not touched.
- **Open in Google Sheets** (O), **Change sheet** (G) and **Use sample data** (Shift+G). Switching keeps each sheet's cache.

If Google refuses the sheet (403 or 404), Settings opens on its own. That usually means you're signed in with an account the sheet isn't shared with: switch account, or share the sheet with that account.

The access token lasts about an hour and is kept in `sessionStorage`, so each tab signs in on its own. After it expires, or if Google rejects it, the app shows "Signed out" and keeps showing the cached data. Edits made while signed out are undone right away (the browser blocks a sign-in popup that isn't triggered by a click), so sign in again first. If you untick the Sheets permission on Google's consent screen, sign-in fails and asks you to allow it.

## What the app does to the sheet

- It owns six tabs and creates them with a header row if they are missing: `App: Accounts` (bank accounts, the home's value as an `asset`, loans as `debt`), `App: Categories`, `App: Joint transfers`, `App: Scenarios` (one row per scenario; its overrides, own categories with their budget lines, and input changes are JSON cells), `App: Inputs` and `App: Budget lines`. Column A is each row's key. Do not reorder the columns; adding rows by hand is fine. Earlier versions also created `App: Transactions`; it is no longer read and can be deleted.

- Transactions come from your own ledger tabs (see below). The app never adds, deletes or reorders ledger rows.
- When `App: Categories` has no data rows, it is seeded from the `Monthly` tab: category name (column A), budget (column D, written to Martin's budget) and parent group (column E). Type is guessed from the parent group and sign, and horizon defaults to 1 month; fix both in the budget view. The app never writes the `Monthly` tab.
- Renaming a category rewrites the `Category` cell of every ledger row in it, with the same checks as recategorizing. `App: Categories` has an `archived` column (`TRUE` or blank) and a `lastReviewed` date column (`yyyy-mm-dd` or blank); the app adds the headers to older sheets.
- Derived budgets: `App: Categories` has a `derivedSplit` column (Martin's share, `0`–`1`, blank for a plain category). `App: Inputs` holds each input's value and unit, or for a computed input a `formula`; `App: Budget lines` holds each line's category, name, order and `formula`. Formulas are JSON expression trees. The computed budgets are written to the category's budget columns; if you edit inputs or lines by hand, the next sync recomputes those budgets and writes them back.
- Rows that don't parse (e.g. an unknown owner) are skipped and counted in the sync status; **Show sync issues** (I) lists them by tab, row and the cell that failed; they are left untouched in the sheet, and their last good copy stays in the cache. A repeated key counts as skipped too: the first row with that key wins, and it is also the row edits are written to.

## Ledger tabs

Each ledger tab has a header row with at least `Konto`, `Date`, `Description`, `Amount`, `Category` and `Beløb for mig`, in any order. A joint ledger may leave out `Beløb for mig`; it is ignored there. `Note` is optional. Other columns (`Projekt`, `Concat-kat`, …) are never read or written.

- **Konto** is the account. Every Konto value gets a row in `App: Accounts` the first time it is seen, owned by Martin or Vibeke if only their ledger uses it, and by Joint otherwise. Change the owner, kind and balance in the app or in that tab.
- **Date** may be `dd/mm/yyyy` text or a real date cell. **Amount** and **Beløb for mig** are negative for money spent, as in the bank.
- **Category** is matched to the app's categories by name, ignoring case. A blank or unknown name shows as uncategorized; the sync status counts the unknown ones, and **Show sync issues** lists each unknown name with its row count, so you can fix their spelling (or add the category).
- A row that appears in several ledgers with the same Konto, date, description and amount is one transaction. Identical rows within one ledger stay separate.
- **Note** is the transaction's note. When the transaction is in several ledgers, the first non-blank note wins.
- Recategorizing or editing a note writes only the `Category` or `Note` cell, in every ledger row the transaction came from. Editing a note fails if one of those tabs has no `Note` column. Rows have no ID: the app remembers each row's tab and row number from the last sync and checks that its Konto, date, description and amount are unchanged before writing. If a row moved or changed, nothing is written, the edit is undone and the app asks you to sync first.

### Whose money a view shows

Every transaction is split into shares: Martin's share is his `Beløb for mig` (or the full `Amount` when blank), Vibeke's is hers, and whatever is left of `Amount` is the joint share. A row that is only in the joint ledger is entirely joint.

- **Martin** and **Vibeke** show their own share of each transaction plus half of the joint share, their own budgets, the accounts they own and half of each joint account.
- **Joint (all)**, the default, shows the full `Amount` of every transaction once, and the sum of Martin's and Vibeke's budgets.

Budgets are per person only: budget a category for your own part plus half of what's left for joint. The `budgetJoint` column in `App: Categories` is no longer used. A value there is split evenly into Martin's and Vibeke's budgets when read, and the cell is cleared the next time that row is saved. Half of each joint transfer counts as moving money to the other person, so equal transfers cancel out. The Joint accounts card compares the transfers with actual spending from joint-owned accounts. Sample data uses the same model, with each transaction's whole amount as its account owner's share.

## How syncing works

- Every collection is cached in IndexedDB, one database per spreadsheet (`budget-sheet:<id>`, one object store per collection), via TanStack DB's IndexedDB collections. The UI renders the cache immediately on load. IndexedDB rather than `localStorage`, because a few years of ledger rows outgrow the roughly 5 MB `localStorage` quota (Safari on iPad hit it on the first sync). Older versions cached in `localStorage`; those keys are deleted on load, and the next sync refills the cache.
- Safari deletes a site's IndexedDB after about 7 days without a visit unless the app is on the Home Screen. Nothing is lost: the next sync refills the cache from the sheet.
- A sync pulls each app tab and the ledger tabs and makes the cache match them: new rows are added, changed rows updated, rows missing from the sheet removed. It runs on load when a valid token exists and when you press Sync now.
- Edits are optimistic: they show immediately, then the row is written to the sheet (found by its key, appended if missing; ledger rows as described above). If the write fails, the edit is rolled back, the cache is left unchanged and a toast explains why. Writes go to the sheet one at a time, in order.
- Code: `src/entities/budget/api/sheet-sync.ts` (sync), `sheet-tables.ts` (row ↔ domain mapping), `ledger.ts` (ledger rows ↔ transactions), `monthly-tab.ts` (seeding), `src/shared/api/google/` (REST client, token, and a fake client for tests).
