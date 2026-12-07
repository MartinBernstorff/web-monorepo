import { z } from "zod";

import { SheetTitleSchema, a1Range } from "../../../shared/api/index.ts";
import type { SheetsClient } from "../../../shared/api/index.ts";
import {
  AccountIdSchema,
  DkkSchema,
  IsoDateSchema,
  SheetRowNumberSchema,
  TransactionDescriptionSchema,
  TransactionIdSchema,
  TransactionSchema,
  TransferringOwnerSchema,
} from "../model/schemas.ts";
import type {
  AccountId,
  Category,
  LedgerRowRef,
  OwnerShares,
  Transaction,
  TransferringOwner,
} from "../model/schemas.ts";
import { parseJson } from "../../../shared/lib/json.ts";
import { dateFromSheetCell } from "./sheet-tables.ts";

export const LedgerTabSchema = z.object({
  title: SheetTitleSchema,
  owner: TransferringOwnerSchema,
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

const LEDGER_FIELDS = {
  konto: "Konto",
  date: "Date",
  description: "Description",
  amount: "Amount",
  category: "Category",
  myAmount: "Beløb for mig",
} as const satisfies Record<string, (typeof LEDGER_HEADERS)[number]>;

export type LedgerColumns = Record<keyof typeof LEDGER_FIELDS, number>;

export class SheetChangedError extends Error {
  constructor() {
    super("The sheet changed — sync first.");
    this.name = "SheetChangedError";
  }
}

export function ledgerColumns(header: readonly string[]): LedgerColumns {
  const trimmed = header.map((cell) => cell.trim());
  const missing = Object.values(LEDGER_FIELDS).filter((name) => !trimmed.includes(name));
  if (missing.length > 0) {
    throw new Error(`A ledger tab is missing the column ${missing.join(", ")}.`);
  }
  const indexOf = (name: (typeof LEDGER_FIELDS)[keyof typeof LEDGER_FIELDS]) =>
    trimmed.indexOf(name);
  return {
    konto: indexOf(LEDGER_FIELDS.konto),
    date: indexOf(LEDGER_FIELDS.date),
    description: indexOf(LEDGER_FIELDS.description),
    amount: indexOf(LEDGER_FIELDS.amount),
    category: indexOf(LEDGER_FIELDS.category),
    myAmount: indexOf(LEDGER_FIELDS.myAmount),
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
});
export type LedgerRow = z.infer<typeof LedgerRowSchema>;

export function parseLedgerRow(
  cells: readonly string[],
  columns: LedgerColumns,
): LedgerRow | undefined {
  const cell = (index: number) => cells[index]?.trim() ?? "";
  const myAmount = cell(columns.myAmount);
  const result = LedgerRowSchema.safeParse({
    konto: cell(columns.konto),
    date: cell(columns.date),
    description: cell(columns.description),
    amount: cell(columns.amount),
    myAmount: myAmount === "" ? null : myAmount,
    categoryName: cell(columns.category),
  });
  return result.success ? result.data : undefined;
}

const isBlankRow = (cells: readonly string[]) => cells.every((cell) => cell.trim() === "");

const normalizedName = (name: string) => name.trim().toLowerCase();

const sameLedgerRow = (row: LedgerRow, transaction: Transaction) =>
  row.konto === transaction.accountId &&
  row.date === transaction.date &&
  row.description === transaction.description &&
  row.amount === transaction.amount;

type Source = { owner: TransferringOwner; ref: LedgerRowRef; row: LedgerRow };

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
  let skippedRows = 0;
  for (const { tab, rows } of ledgers) {
    const [header = [], ...body] = rows;
    const columns = ledgerColumns(header);
    const occurrences = new Map<string, number>();
    for (const [index, cells] of body.entries()) {
      if (isBlankRow(cells)) {
        continue;
      }
      const row = parseLedgerRow(cells, columns);
      if (row === undefined) {
        skippedRows += 1;
        continue;
      }
      const content = [row.konto, row.date, row.description, row.amount].join("|");
      const occurrence = occurrences.get(content) ?? 0;
      occurrences.set(content, occurrence + 1);
      const key = `${content}#${occurrence}`;
      const source = {
        owner: tab.owner,
        ref: { tab: tab.title, row: SheetRowNumberSchema.parse(index + 2) },
        row,
      };
      groups.set(key, [...(groups.get(key) ?? []), source]);
    }
  }

  let unknownCategoryRows = 0;
  const accountOwners = new Map<AccountId, Set<TransferringOwner>>();
  const transactions = [...groups].flatMap(([key, sources]) => {
    const [first] = sources;
    if (first === undefined) {
      return [];
    }
    const shares: OwnerShares = {};
    for (const { owner, row } of sources) {
      shares[owner] = DkkSchema.parse((shares[owner] ?? 0) + (row.myAmount ?? row.amount));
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
      unknownCategoryRows += 1;
    }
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
      }),
    ];
  });
  return { transactions, accountOwners, skippedRows, unknownCategoryRows };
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

export function ledgerCategoryUpdates(
  client: SheetsClient,
  transaction: Transaction,
  categoryName: string,
) {
  return Promise.all(
    transaction.ledgerRows.map(async (ref) => {
      const [[header = []], [cells = []]] = await Promise.all([
        client.readRows(a1Range(ref.tab, "1:1"), "unformatted"),
        client.readRows(a1Range(ref.tab, `${ref.row}:${ref.row}`), "unformatted"),
      ]);
      const columns = ledgerColumns(header);
      const current = parseLedgerRow(cells, columns);
      if (current === undefined || !sameLedgerRow(current, transaction)) {
        throw new SheetChangedError();
      }
      return {
        range: a1Range(ref.tab, `${columnLetter(columns.category)}${ref.row}`),
        rows: [[categoryName]],
      };
    }),
  );
}
