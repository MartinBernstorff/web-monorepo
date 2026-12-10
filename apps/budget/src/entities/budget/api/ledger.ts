import { z } from "zod";

import { SheetTitleSchema, a1Range } from "../../../shared/api/index.ts";
import type { SheetsClient } from "../../../shared/api/index.ts";
import {
  AccountIdSchema,
  CategoryNameSchema,
  DkkSchema,
  IsoDateSchema,
  SheetRowNumberSchema,
  TransactionDescriptionSchema,
  TransactionIdSchema,
  TransactionNoteSchema,
  OwnerSchema,
  TransactionSchema,
} from "../model/schemas.ts";
import type {
  AccountId,
  Category,
  CategoryName,
  LedgerRowRef,
  Owner,
  OwnerShares,
  Transaction,
} from "../model/schemas.ts";
import { parseJson } from "../../../shared/lib/json.ts";
import { dateFromSheetCell } from "./sheet-tables.ts";
import type { SkippedRow } from "./sheet-tables.ts";

export const LedgerTabSchema = z.object({
  title: SheetTitleSchema,
  owner: OwnerSchema,
});
export type LedgerTab = z.infer<typeof LedgerTabSchema>;
const LedgerTabsSchema = z.array(LedgerTabSchema);

export type LedgerTabsStore = {
  read: () => readonly LedgerTab[];
  write: (tabs: readonly LedgerTab[]) => void;
};

export function createLedgerTabsStore(
  storage: Pick<Storage, "getItem" | "setItem">,
  key: string,
): LedgerTabsStore {
  return {
    read: () => {
      const parsed = LedgerTabsSchema.safeParse(parseJson(storage.getItem(key)));
      return parsed.success ? parsed.data : [];
    },
    write: (tabs) => {
      storage.setItem(key, JSON.stringify(tabs));
    },
  };
}

export const LEDGER_HEADERS = [
  "Konto",
  "Date",
  "Description",
  "Amount",
  "Category",
  "Projekt",
  "Concat-kat",
  "Note",
  "Beløb for mig",
] as const;

const REQUIRED_LEDGER_FIELDS = {
  konto: "Konto",
  date: "Date",
  description: "Description",
  amount: "Amount",
  category: "Category",
} as const satisfies Record<string, (typeof LEDGER_HEADERS)[number]>;
const MY_AMOUNT_HEADER = "Beløb for mig";
const NOTE_HEADER = "Note";
const HEADER_OF_ROW_FIELD = {
  ...REQUIRED_LEDGER_FIELDS,
  categoryName: REQUIRED_LEDGER_FIELDS.category,
  myAmount: MY_AMOUNT_HEADER,
  note: NOTE_HEADER,
} as const;
const LEDGER_ROW_FIELDS = [
  "konto",
  "date",
  "description",
  "amount",
  "myAmount",
  "categoryName",
  "note",
] as const satisfies readonly (keyof typeof HEADER_OF_ROW_FIELD)[];

export type LedgerColumns = Record<keyof typeof REQUIRED_LEDGER_FIELDS, number> & {
  myAmount: number | undefined;
  note: number | undefined;
};

export class SheetChangedError extends Error {
  constructor() {
    super("The sheet changed — sync first.");
    this.name = "SheetChangedError";
  }
}

export function ledgerColumns(header: readonly string[]): LedgerColumns {
  const trimmed = header.map((cell) => cell.trim());
  const missing = Object.values(REQUIRED_LEDGER_FIELDS).filter((name) => !trimmed.includes(name));
  if (missing.length > 0) {
    throw new Error(`A ledger tab is missing the column ${missing.join(", ")}.`);
  }
  const indexOf = (name: string) => trimmed.indexOf(name);
  const optionalIndexOf = (name: string) => {
    const index = indexOf(name);
    return index === -1 ? undefined : index;
  };
  return {
    konto: indexOf(REQUIRED_LEDGER_FIELDS.konto),
    date: indexOf(REQUIRED_LEDGER_FIELDS.date),
    description: indexOf(REQUIRED_LEDGER_FIELDS.description),
    amount: indexOf(REQUIRED_LEDGER_FIELDS.amount),
    category: indexOf(REQUIRED_LEDGER_FIELDS.category),
    myAmount: optionalIndexOf(MY_AMOUNT_HEADER),
    note: optionalIndexOf(NOTE_HEADER),
  };
}

const SheetAmountSchema = z
  .string()
  .trim()
  .min(1)
  .transform(Number)
  .pipe(z.number().finite())
  .transform((value) => DkkSchema.parse(-Math.round(value)));

const LedgerRowSchema = z.object({
  konto: AccountIdSchema,
  date: z.string().trim().transform(dateFromSheetCell).pipe(IsoDateSchema),
  description: z.string().trim().pipe(TransactionDescriptionSchema),
  amount: SheetAmountSchema,
  myAmount: SheetAmountSchema.nullable(),
  categoryName: z.string().trim(),
  note: TransactionNoteSchema,
});
export type LedgerRow = z.infer<typeof LedgerRowSchema>;

function readLedgerRow(cells: readonly string[], columns: LedgerColumns) {
  const cell = (index: number | undefined) =>
    index === undefined ? "" : (cells[index]?.trim() ?? "");
  const raw = {
    konto: cell(columns.konto),
    date: cell(columns.date),
    description: cell(columns.description),
    amount: cell(columns.amount),
    myAmount: cell(columns.myAmount),
    categoryName: cell(columns.category),
    note: cell(columns.note),
  };
  const result = LedgerRowSchema.safeParse({
    ...raw,
    myAmount: raw.myAmount === "" ? null : raw.myAmount,
  });
  if (result.success) {
    return { row: result.data, unreadable: [] };
  }
  const fields = new Set(result.error.issues.map(({ path: [field] }) => field));
  const unreadable = LEDGER_ROW_FIELDS.filter((field) => fields.has(field)).map((field) => ({
    column: HEADER_OF_ROW_FIELD[field],
    value: raw[field],
  }));
  return { row: undefined, unreadable };
}

export function parseLedgerRow(
  cells: readonly string[],
  columns: LedgerColumns,
): LedgerRow | undefined {
  return readLedgerRow(cells, columns).row;
}

const isBlankRow = (cells: readonly string[]) => cells.every((cell) => cell.trim() === "");

const normalizedName = (name: string) => name.trim().toLowerCase();

const sameLedgerRow = (row: LedgerRow, transaction: Transaction) =>
  row.konto === transaction.accountId &&
  row.date === transaction.date &&
  row.description === transaction.description &&
  row.amount === transaction.amount;

type Source = { owner: Owner; ref: LedgerRowRef; row: LedgerRow };

export function transactionsFromLedgers({
  ledgers,
  categories,
}: {
  ledgers: readonly { tab: LedgerTab; rows: readonly (readonly string[])[] }[];
  categories: readonly Pick<Category, "id" | "name">[];
}) {
  const categoryIdByName = new Map(
    categories.map((category) => [normalizedName(category.name), category.id]),
  );
  const groups = new Map<string, Source[]>();
  const skippedRows: SkippedRow[] = [];
  for (const { tab, rows } of ledgers) {
    const [header = [], ...body] = rows;
    const columns = ledgerColumns(header);
    if (tab.owner !== "joint" && columns.myAmount === undefined) {
      throw new Error(`The ledger tab ${tab.title} is missing the column ${MY_AMOUNT_HEADER}.`);
    }
    const occurrences = new Map<string, number>();
    for (const [index, cells] of body.entries()) {
      if (isBlankRow(cells)) {
        continue;
      }
      const sheetRow = SheetRowNumberSchema.parse(index + 2);
      const { row, unreadable } = readLedgerRow(cells, columns);
      if (row === undefined) {
        skippedRows.push({
          tab: tab.title,
          row: sheetRow,
          reason: "unreadable",
          cells: unreadable,
        });
        continue;
      }
      const content = [row.konto, row.date, row.description, row.amount].join("|");
      const occurrence = occurrences.get(content) ?? 0;
      occurrences.set(content, occurrence + 1);
      const key = `${content}#${occurrence}`;
      const source = {
        owner: tab.owner,
        ref: { tab: tab.title, row: sheetRow },
        row,
      };
      groups.set(key, [...(groups.get(key) ?? []), source]);
    }
  }

  const unknownCategories = new Map<string, { name: CategoryName; rows: number }>();
  const accountOwners = new Map<AccountId, Set<Owner>>();
  const transactions = [...groups].flatMap(([key, sources]) => {
    const [first] = sources;
    if (first === undefined) {
      return [];
    }
    const shares: OwnerShares = {};
    for (const { owner, row } of sources) {
      if (owner !== "joint") {
        shares[owner] = DkkSchema.parse((shares[owner] ?? 0) + (row.myAmount ?? row.amount));
      }
      accountOwners.set(row.konto, (accountOwners.get(row.konto) ?? new Set()).add(owner));
    }
    const unshared = first.row.amount - (shares.martin ?? 0) - (shares.vibeke ?? 0);
    if (unshared !== 0) {
      shares.joint = DkkSchema.parse(unshared);
    }
    const categoryName = sources
      .map((source) => source.row.categoryName)
      .find((name) => name !== "");
    const categoryId =
      categoryName === undefined ? undefined : categoryIdByName.get(normalizedName(categoryName));
    if (categoryName !== undefined && categoryId === undefined) {
      const known = unknownCategories.get(normalizedName(categoryName));
      unknownCategories.set(normalizedName(categoryName), {
        name: known?.name ?? CategoryNameSchema.parse(categoryName),
        rows: (known?.rows ?? 0) + 1,
      });
    }
    const note = sources.map((source) => source.row.note).find((text) => text !== "");
    return [
      TransactionSchema.parse({
        id: TransactionIdSchema.parse(key),
        date: first.row.date,
        description: first.row.description,
        amount: first.row.amount,
        categoryId: categoryId ?? null,
        accountId: first.row.konto,
        counterpartAccountId: null,
        shares,
        ledgerRows: sources.map((source) => source.ref),
        note,
      }),
    ];
  });
  return {
    transactions,
    accountOwners,
    skippedRows,
    unknownCategories: [...unknownCategories.values()].toSorted((a, b) => b.rows - a.rows),
  };
}

export function columnLetter(index: number): string {
  const letter = String.fromCodePoint(65 + (index % 26));
  return index < 26 ? letter : `${columnLetter(Math.floor(index / 26) - 1)}${letter}`;
}

export function readLedgers(client: SheetsClient, tabs: readonly LedgerTab[]) {
  return Promise.all(
    tabs.map(async (tab) => ({
      tab,
      rows: await client.readRows(a1Range(tab.title), "unformatted"),
    })),
  );
}

export type LedgerCellValues = { category?: string; note?: string };

export type LedgerEdit = { transaction: Transaction; values: LedgerCellValues };

export async function ledgerCellUpdates(client: SheetsClient, edits: readonly LedgerEdit[]) {
  const targets = edits.flatMap(({ transaction, values }) =>
    transaction.ledgerRows.map((ref) => ({ ref, transaction, values })),
  );
  if (targets.length === 0) {
    return [];
  }
  const tabs = [...new Set(targets.map(({ ref }) => ref.tab))];
  const fetched = await client.readRanges(
    [
      ...tabs.map((tab) => a1Range(tab, "1:1")),
      ...targets.map(({ ref }) => a1Range(ref.tab, `${ref.row}:${ref.row}`)),
    ],
    "unformatted",
  );
  return targets.flatMap(({ ref, transaction, values }, index) => {
    const columns = ledgerColumns(fetched[tabs.indexOf(ref.tab)]?.[0] ?? []);
    const current = parseLedgerRow(fetched[tabs.length + index]?.[0] ?? [], columns);
    if (current === undefined || !sameLedgerRow(current, transaction)) {
      throw new SheetChangedError();
    }
    if (values.note !== undefined && columns.note === undefined) {
      throw new Error(`The ledger tab ${ref.tab} has no ${NOTE_HEADER} column. Add one first.`);
    }
    const cell = (column: number | undefined, value: string | undefined) =>
      column === undefined || value === undefined
        ? []
        : [{ range: a1Range(ref.tab, `${columnLetter(column)}${ref.row}`), rows: [[value]] }];
    return cell(columns.category, values.category).concat(cell(columns.note, values.note));
  });
}
