# budget

Household budget app. Start it with `moon run budget:dev`. `prototype.html` is the HTML prototype it is built from.

## Deploy

Served as static assets by a Cloudflare Worker (`wrangler.jsonc`); there is no backend. `moon ci` runs `budget:deploy` when the app is affected: pull requests run `wrangler deploy --dry-run`, pushes to `main` deploy for real using the repository secret `CLOUDFLARE_API_TOKEN`. Vite bakes `VITE_GOOGLE_CLIENT_ID` and `VITE_GOOGLE_SPREADSHEET_ID` in at build time, so CI reads them from repository variables, not from the Worker. To deploy by hand, run `pnpm exec wrangler login` in `apps/budget`, then `moon run budget:deploy`.

## Data

- Domain schemas (zod, branded) live in `src/entities/budget/model/schemas.ts`.
- All TanStack DB collections are created in `src/entities/budget/api/collections.ts` (`createBudgetCollections`). Pages read them through `useCategories` / `useAccounts` / `useTransactions` and never create collections themselves, so the data source can change in one place.
- Collections are IndexedDB-backed (`openBudgetDatabase` + `createBudgetCollections`). There are two data sources, chosen in the sidebar:
  - **Sample data** (default): on first load `seedSampleDataIfEmpty` fills the collections with deterministic sample data (`api/sample-data.ts`). Delete the `budget-sample` IndexedDB database to reseed.
  - **Google Sheet**: the IndexedDB cache syncs with the user's sheet. See [google-sheets.md](google-sheets.md) for setup and behavior.
- Amounts are integer DKK. Positive is money out, negative is money in.

## Routing

TanStack Router, code-based, in `src/app/router.tsx`. Each view is a route (`/budget`, `/transactions`, `/inbox`, `/review`, `/compare`; `/` redirects to `/budget`). Every table's search, column filters and sort are search params (`TransactionViewSchema` in `src/features/transaction-table/model/view.ts`, `BudgetViewSchema` in `src/pages/budget/model/view.ts`). On `/budget` the open category dialog is the `category` param and its transaction table's view is nested under `detail`, which resets when the dialog closes or changes category. So they survive reload and Back undoes them; typing in search replaces the history entry instead of adding one. Pages stay router-agnostic: route components in `src/app/routes/*.lazy.tsx` read the URL and pass values and callbacks as props. Each route component is its own chunk, and `AppShell` preloads all of them after the first render so navigation never waits on a download.

## Tables

All tables render through ui-lib's `DataTable` (TanStack Table): each column header sorts on click, and the funnel next to a filterable column opens that column's filter. The table's own column filters do the filtering, so each filter's option counts reflect the other active filters.

Transactions, To categorize and the category dialog share `src/features/transaction-table`. Date, Account, Amount and Category are filterable. Amount filters on the absolute amount plus a money in/out direction. Description has no column filter; search covers it. Clicking a description or date filters by it: in place on Transactions and To categorize, and in the dialog by opening Transactions. Each row's note is edited in place and saved on Enter or blur; clearing it removes the note. Search also matches notes.

The budget table lists every budgetable category, sorted by variance (worst first) by default. Group, Type and Horizon are filterable; search matches category and group names. Group by (B cycles None, Group, Type; kept in the URL as `groupBy`) puts a header with the group's budget and actual subtotals above each group's categories. Groups appear in the order of their first category under the current sort, so sorting by the Group or Type column orders the groups too.

## Tests

`vitest.setup.ts` raises Testing Library's `findBy*`/`waitFor` timeout to 5 s. Routes are lazy, so the first test that renders one waits for Vite to transform the route modules; on CI's shared runners that takes over the 1 s default.

## Categories

Add a category from the budget view (N); its detail dialog opens so you can set a budget. In the detail dialog, Rename (R) keeps names unique ignoring case, because ledger rows refer to categories by name. Archive (A) hides a category from the budget, its totals, category pickers and inbox suggestions, but keeps its transactions; Show archived (A on the budget view) lists archived categories so they can be restored. Delete (Mod+Backspace) is only allowed while no transaction or account uses the category; archive it otherwise. Change group (G) moves it to another group.

A group is the `parent` text its categories share, not a record of its own: it exists while it has categories, so you create one by adding or moving a category into it. Group names match ignoring case, so typing `mad` reuses `Mad`. Edit groups (E) renames a group (renaming to another group's name merges them) or deletes it with its categories, which is only allowed while none of them is in use.

## Derived budgets

A derived category's budget is computed instead of typed: Make derived (D in its detail dialog) turns the current budget into one `kr/month` budget line, and Make plain (D again) keeps the current budgets and drops the lines. The budget is the sum of the lines, split by Martin's share (Vibeke gets the rest), and is read-only in the budget table and dialog.

A budget line is a formula such as `{Car kWh} * {Electricity price} + 39 kr/month`: inputs in braces, numbers with an optional unit (`4,5 kr/kWh`, `0,2`), `+ - * /` and parentheses. Typing `{` opens a picker of inputs that previews the result of each choice; each budget line sits on one row (name, formula, monthly amount) with the formula's values and result on a single line below, while a computed input's field gets a row per value with the running total so far. Add line (N) focuses the new line's name. The field saves on Enter or blur, but only once the formula parses; Esc drops the edit. ⌘/Ctrl-click an input in the field, or click it in the rows below a computed input, to open it on Inputs (`/inputs?input=<id>` scrolls to and highlights its row). Back the other way, the names in an input's Used by column open that category's dialog on Budget, or jump to the computed input that uses it. Formulas are stored as an expression tree that refers to inputs by id, so renaming an input updates every formula; the text is rebuilt from the tree. `+` and `-` need the same unit on both sides (amounts over different time units are converted to per month first). Inputs are shared across categories and listed on Inputs (6, `/inputs`); an input is entered (value and unit) or computed from other inputs. Units are free words that cancel like algebra; only `kr` and the time units (`day`, `week`, `month`, `quarter`, `year`) mean anything, and time converts to months. A line that doesn't come out as kr per time, adds different units, uses a missing input or divides by zero counts as 0 and is flagged in the dialog and the budget table. An input can't be deleted while a line or another input uses it, and a computed input can't use itself.

Every edit to an input, line or split recomputes the stored budgets of all derived categories it affects in the same undoable change, so Review, Compare and cashflow keep reading one number. The model lives in `src/entities/budget/model/units.ts`, `derivation.ts` and `formula-text.ts` (parsing and formatting the text).

While you edit a scenario, a derived category's budget is editable like any other: the scenario stores an override on top of the computed budget, which stays as the lines say.

A scenario can also change inputs. While one is edited, value and formula edits on Inputs and in a derived category's dialog go to the scenario instead of the real input (Inputs has the same scenario bar as Budget, and the scenarios carry over when you open an input from a formula). Every derived budget that uses a changed input is recomputed in the combined view, and the change is attributed to that scenario like any other: a dot on the cell and a line in its breakdown. When several applied scenarios change the same input, the last one wins. A changed input shows its real value and a Restore button. A scenario's own categories can be derived too: open one from the table while editing its scenario and Make derived (D). Its lines live in the scenario, not in `App: Budget lines`, and its budget is read-only in the table. An input can't be deleted while a scenario changes it or uses it in its own lines.

Apply to real budget writes the input changes to the real inputs, adds the scenario's categories with their lines, and recomputes every derived budget in one undoable change. An amount override on a derived category becomes an extra `kr/month` line named after the scenario, so the category stays derived; it is split by the category's share, not per person as the override was.

## Scenarios

A scenario is a possible future, such as a new car or a kid, shown as a chip above the budget table. It stores overrides on top of the real budget, not a copy of it, so later edits to the real budget flow into every scenario. An override is either a change per person (`+1.500`) or a removal (the category becomes 0, which beats any change). A scenario can also hold categories of its own, which have no horizon and exist nowhere else.

Clicking a chip (Alt+1…9) turns the scenario on or off. Its pencil (Alt+Shift+1…9) makes it the one you edit, turning it on if needed; with none picked, the last one turned on is edited. The edited scenario's chip is outlined and holds its actions: a ⋯ menu and delete. Real budget (Alt+0) turns them all off. Applied scenarios add up, and are kept in the URL (`?scenarios=…&editing=…`). While any is applied, the table shows the combined budget: you type the total you want and the edited scenario stores the difference, dots mark which scenarios changed a cell (hover for the breakdown), and Actual / vs. budget become Real / Δ vs real. Review and Compare always use the real budget.

Move to scenario (M) in a category's details takes it out of the real budget and makes it one of the scenario's own categories, with the budget it had in that scenario (a derived category stays derived: its lines move into the scenario, and a change the scenario had for it becomes a line, as on apply). Like Delete, it needs a category no transaction or account uses. Undo puts it back.

Apply to real budget (Shift+A) adds the scenario's changes to the real budget, archives what it removes, turns its own categories into real ones (horizon Monthly) and deletes the scenario; it refuses while one of its categories' names is taken. New scenario (Shift+N), Rename (Shift+R), Duplicate (Shift+D) and Delete (Mod+Backspace) round it out; Rename, Duplicate and Apply act on the edited scenario.

## Review

Review (`/review`) walks through three steps; Mod+Enter moves on. First the To categorize table. Then every unarchived category, ranked by absolute deviation between actual and budget (over and under alike), opened one by one in the category dialog, where J on the last one finishes. The ranking is frozen when this step starts, so fixing a budget doesn't reshuffle the list. Last a summary: transactions categorized, budgets changed and budgeted cashflow before and after. The "before" snapshot lives in the page, so a reload starts it over.

Opening a category during a review sets its `lastReviewed` date to today, shown in the review list and the category dialog. The list's ticks are the categories reviewed today.

Over/under amounts are rounded by the budget's size: to 100 above kr 1.000, 50 above kr 200, 10 otherwise. An amount that rounds to 0 is "on budget".

## Compare

`/compare` sets Martin's and Vibeke's monthly spending side by side per fixed or variable category, each carrying half of joint spending and budgets (the same split as the person scopes). One switch (M) picks Actual or Budget: bars and sort both follow it, largest Martin-over-Vibeke difference first. In Actual, a tick marks each person's budget. Categories where they are equal are hidden until Show equal (E); totals always include them. Clicking a category name opens its detail dialog, where J/K step through the comparison's order.

## Undo

Every mutation goes through ui-lib's `runUndoable`: it applies the change and shows a toast whose Undo button (hotkey Z) reverts it. Row edits use `runUndoableRowChanges` with `RowChange` before/after patches. The one exception is marking a category reviewed: its toast would replace the toast of the budget edit just made, so Z would undo the wrong thing.

## Hotkeys

1–5 switch views, J/K step to the next/previous category in the category dialog, P cycles the scope (Joint (all), the default, then Martin and Vibeke, who each count half of every joint transaction, budget and account), Z undoes the last change. In any table, `/` focuses search, S cycles the sort column, Shift+S reverses it and X clears all column filters. Transaction tables open the Date, Account, Amount and Category filters with Shift+D, Shift+A, Shift+M and Shift+C; the budget table opens Group, Type and Horizon with Shift+G, Shift+T and Shift+H.
