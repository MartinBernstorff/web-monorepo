import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@web-monorepo/ui-lib";

import type { SyncIssues } from "../entities/budget/index.ts";

const MAX_EXAMPLES = 5;

type SkippedRow = SyncIssues["skippedRows"][number];

const describeCell = ({ column, value }: SkippedRow["cells"][number]) => {
  if (value === undefined) {
    return column;
  }
  return `${column} ${value === "" ? "empty" : `“${value}”`}`;
};

function problemOf(row: SkippedRow) {
  const columns = row.cells.map((cell) => cell.column).join(", ");
  return row.reason === "duplicate-key"
    ? `Duplicate ${columns}`
    : `${columns === "" ? "Row" : columns} couldn’t be read`;
}

function groupSkippedRows(rows: readonly SkippedRow[]) {
  const groups = new Map<string, { tab: SkippedRow["tab"]; problem: string; rows: SkippedRow[] }>();
  for (const row of rows) {
    const problem = problemOf(row);
    const key = `${row.tab}\u0000${problem}`;
    const group = groups.get(key) ?? { tab: row.tab, problem, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].toSorted((a, b) => b.rows.length - a.rows.length);
}

export function issueCount(issues: SyncIssues) {
  return issues.skippedRows.length + issues.unknownCategories.length;
}

export function SyncIssuesDialog({
  issues,
  open,
  onClose,
}: {
  issues: SyncIssues;
  open: boolean;
  onClose: () => void;
}) {
  const unknownRows = issues.unknownCategories.reduce((sum, category) => sum + category.rows, 0);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogPopup className="max-w-2xl">
        <HotkeysProvider
          scope="sync-issues"
          exclusive={{ allow: [ACTION_TOAST_HOTKEY_SCOPE] }}
          enabled={open}
        >
          <DialogHeader>
            <DialogTitle>Sync issues</DialogTitle>
            <DialogDescription>
              Fix these in the sheet, or add the missing categories to App: Categories, then sync
              again.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-6 text-sm">
            {issues.unknownCategories.length === 0 ? undefined : (
              <section aria-label="Unknown categories">
                <h3 className="font-semibold">
                  Unknown categories{" "}
                  <span className="font-normal text-muted-foreground">
                    · {unknownRows} rows shown as uncategorized
                  </span>
                </h3>
                <table className="mt-2 w-full text-left tabular-nums">
                  <thead className="text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="py-1 font-medium">Category in the ledger</th>
                      <th className="py-1 text-right font-medium">Rows</th>
                    </tr>
                  </thead>
                  <tbody>
                    {issues.unknownCategories.map((category) => (
                      <tr key={category.name} className="border-b border-border/50 last:border-0">
                        <td className="py-1">{category.name}</td>
                        <td className="py-1 text-right">{category.rows}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
            {issues.skippedRows.length === 0 ? undefined : (
              <section aria-label="Skipped rows">
                <h3 className="font-semibold">
                  Skipped rows{" "}
                  <span className="font-normal text-muted-foreground">
                    · {issues.skippedRows.length} rows couldn’t be read
                  </span>
                </h3>
                <ul className="mt-2 flex flex-col gap-3">
                  {groupSkippedRows(issues.skippedRows).map((group) => (
                    <li key={`${group.tab}:${group.problem}`}>
                      <p>
                        <span className="font-medium">{group.tab}</span> · {group.problem} ·{" "}
                        {group.rows.length} rows
                      </p>
                      <ul className="mt-1 text-xs text-muted-foreground">
                        {group.rows.slice(0, MAX_EXAMPLES).map((row) => (
                          <li key={row.row}>
                            Row {row.row}: {row.cells.map(describeCell).join(", ")}
                          </li>
                        ))}
                        {group.rows.length > MAX_EXAMPLES ? (
                          <li>
                            …and rows{" "}
                            {group.rows
                              .slice(MAX_EXAMPLES)
                              .map((row) => row.row)
                              .join(", ")}
                          </li>
                        ) : undefined}
                      </ul>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </DialogPanel>
        </HotkeysProvider>
      </DialogPopup>
    </Dialog>
  );
}
