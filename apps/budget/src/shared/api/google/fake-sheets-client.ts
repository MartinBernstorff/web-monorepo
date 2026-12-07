import { SheetIdSchema, SheetTitleSchema, SheetsApiError } from "./sheets-client.ts";
import type { A1Range, CellValue, SheetRow, SheetsClient, SheetTitle } from "./sheets-client.ts";

type FakeTab = { sheetId: number; rows: CellValue[][] };

const settle = <T>(work: () => T) =>
  new Promise<T>((resolve) => {
    resolve(work());
  });

const RANGE_PATTERN = /^'((?:[^']|'')+)'(?:!A(\d+)?(?::A)?)?$/u;

export function createFakeSheetsClient(initialTabs: Record<string, readonly SheetRow[]> = {}) {
  const tabs = new Map<SheetTitle, FakeTab>();
  let nextSheetId = 0;
  const addTab = (title: SheetTitle, rows: readonly SheetRow[] = []) => {
    const tab = { sheetId: nextSheetId, rows: rows.map((row) => [...row]) };
    nextSheetId += 1;
    tabs.set(title, tab);
    return tab;
  };
  for (const [title, rows] of Object.entries(initialTabs)) {
    addTab(SheetTitleSchema.parse(title), rows);
  }

  const control = { failWrites: false, calls: 0 };

  function resolve(range: A1Range) {
    const match = RANGE_PATTERN.exec(range);
    const title = match?.[1];
    if (match === null || title === undefined) {
      throw new Error(`Fake Sheets client cannot parse range ${range}`);
    }
    const tab = tabs.get(SheetTitleSchema.parse(title.replaceAll("''", "'")));
    if (tab === undefined) {
      throw new SheetsApiError(400, `Unable to parse range: ${range}`);
    }
    const startRow = match[2];
    return {
      tab,
      startIndex: startRow === undefined ? 0 : Number(startRow) - 1,
      columnOnly: range.endsWith(":A"),
    };
  }

  function beginWrite() {
    control.calls += 1;
    if (control.failWrites) {
      throw new SheetsApiError(503, "The service is currently unavailable.");
    }
  }

  const client: SheetsClient = {
    listTabs: () =>
      settle(() => {
        control.calls += 1;
        return [...tabs].map(([title, tab]) => ({
          title,
          sheetId: SheetIdSchema.parse(tab.sheetId),
        }));
      }),
    addTab: (title) =>
      settle(() => {
        beginWrite();
        if (tabs.has(title)) {
          throw new SheetsApiError(400, `A sheet with the name "${title}" already exists.`);
        }
        return { title, sheetId: SheetIdSchema.parse(addTab(title).sheetId) };
      }),
    readRows: (range) =>
      settle(() => {
        control.calls += 1;
        const { tab, startIndex, columnOnly } = resolve(range);
        return tab.rows
          .slice(startIndex)
          .map((row) => (columnOnly ? row.slice(0, 1) : row).map(String));
      }),
    updateRows: (updates) =>
      settle(() => {
        beginWrite();
        for (const update of updates) {
          const { tab, startIndex } = resolve(update.range);
          update.rows.forEach((row, offset) => {
            tab.rows[startIndex + offset] = [...row];
          });
        }
      }),
    appendRows: (range, rows) =>
      settle(() => {
        beginWrite();
        resolve(range).tab.rows.push(...rows.map((row) => [...row]));
      }),
    deleteRows: (sheetId, rowIndexes) =>
      settle(() => {
        beginWrite();
        const tab = [...tabs.values()].find((candidate) => candidate.sheetId === sheetId);
        if (tab === undefined) {
          throw new SheetsApiError(400, `No sheet with id ${sheetId}`);
        }
        const doomed = new Set(rowIndexes);
        tab.rows = tab.rows.filter((_, index) => !doomed.has(index));
      }),
  };

  return {
    client,
    control,
    rows: (title: string) => tabs.get(SheetTitleSchema.parse(title))?.rows,
  };
}
