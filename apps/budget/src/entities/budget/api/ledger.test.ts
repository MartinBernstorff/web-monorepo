import { describe, expect, test } from "vitest";

import { SheetTitleSchema } from "../../../shared/api/index.ts";
import { amountInScope } from "../model/scope.ts";
import { CategorySchema } from "../model/schemas.ts";
import { LEDGER_HEADERS, ledgerColumns, transactionsFromLedgers } from "./ledger.ts";

const HEADER = [...LEDGER_HEADERS];
const CATEGORIES = [
  CategorySchema.parse({
    id: "restaurant",
    name: "Restaurant/eat out",
    parent: "Mad",
    type: "variable",
    horizon: "1m",
    budgets: { martin: 1000, vibeke: 1000, joint: 0 },
    sheetOrder: 0,
  }),
];

const martinLedger = (rows: readonly (readonly string[])[]) => ({
  tab: { title: SheetTitleSchema.parse("Ledger"), owner: "martin" as const },
  rows: [HEADER, ...rows],
});
const vibekeLedger = (rows: readonly (readonly string[])[]) => ({
  tab: { title: SheetTitleSchema.parse("vledger"), owner: "vibeke" as const },
  rows: [HEADER, ...rows],
});

const TZATZIKI = ["Fælleskonto", "22/08/2025", "Tzatziki Aps", "-180", "Restaurant/eat out"];

function row(base: readonly string[], myAmount: string) {
  return [...base, "", "", "", myAmount];
}

describe("ledger columns", () => {
  test("finds the columns by header, wherever they are", () => {
    const columns = ledgerColumns([
      "Date",
      "Konto",
      ...HEADER.filter((h) => !["Date", "Konto"].includes(h)),
    ]);
    expect(columns.date).toBe(0);
    expect(columns.konto).toBe(1);
  });

  test("a tab without the ledger headers is rejected", () => {
    expect(() => ledgerColumns(["Konto", "Date"])).toThrow("Description");
  });
});

describe("transactionsFromLedgers", () => {
  test("maps a ledger row to a transaction with the app's outflow-positive sign", () => {
    const result = transactionsFromLedgers({
      ledgers: [martinLedger([row(TZATZIKI, "-90")])],
      categories: CATEGORIES,
    });

    expect(result.skippedRows).toBe(0);
    expect(result.transactions).toEqual([
      expect.objectContaining({
        date: "2025-08-22",
        description: "Tzatziki Aps",
        amount: 180,
        accountId: "Fælleskonto",
        categoryId: "restaurant",
        counterpartAccountId: null,
        shares: { martin: 90, joint: 90 },
        ledgerRows: [{ tab: "Ledger", row: 2 }],
      }),
    ]);
  });

  test.each([
    ["22/08/2025", "2025-08-22"],
    ["2/8/2025", "2025-08-02"],
    ["45891", "2025-08-22"],
    ["2025-08-22", "2025-08-22"],
  ])("reads the date %j as %s", (date, expected) => {
    const result = transactionsFromLedgers({
      ledgers: [martinLedger([row(["Lønkonto", date, "Netto", "-50", ""], "")])],
      categories: CATEGORIES,
    });
    expect(result.transactions[0]?.date).toBe(expected);
  });

  test("a blank Beløb for mig falls back to Amount", () => {
    const result = transactionsFromLedgers({
      ledgers: [martinLedger([row(["Lønkonto", "01/09/2025", "Netto", "-50.4", ""], "")])],
      categories: CATEGORIES,
    });
    expect(result.transactions[0]?.shares).toEqual({ martin: 50 });
  });

  test("a blank or unknown category is uncategorized, and unknown names are counted", () => {
    const result = transactionsFromLedgers({
      ledgers: [
        martinLedger([
          row(["Lønkonto", "01/09/2025", "Netto", "-50", ""], ""),
          row(["Lønkonto", "02/09/2025", "Bilka", "-60", "Groceries?"], ""),
          row(["Lønkonto", "03/09/2025", "Café", "-70", " restaurant/EAT OUT "], ""),
        ]),
      ],
      categories: CATEGORIES,
    });
    expect(result.transactions.map((transaction) => transaction.categoryId)).toEqual([
      null,
      null,
      "restaurant",
    ]);
    expect(result.unknownCategoryRows).toBe(1);
  });

  test("rows that don't parse are skipped and counted", () => {
    const result = transactionsFromLedgers({
      ledgers: [
        martinLedger([
          row(["", "01/09/2025", "Netto", "-50", ""], ""),
          row(["Lønkonto", "someday", "Netto", "-50", ""], ""),
          row(["Lønkonto", "01/09/2025", "Netto", "lots", ""], ""),
          ["", "", "", "", ""],
        ]),
      ],
      categories: CATEGORIES,
    });
    expect(result.transactions).toEqual([]);
    expect(result.skippedRows).toBe(3);
  });

  test("a row in both ledgers is one transaction with both people's shares", () => {
    const result = transactionsFromLedgers({
      ledgers: [martinLedger([row(TZATZIKI, "-90")]), vibekeLedger([row(TZATZIKI, "-90")])],
      categories: CATEGORIES,
    });

    expect(result.transactions).toHaveLength(1);
    const [transaction] = result.transactions;
    expect(transaction?.shares).toEqual({ martin: 90, vibeke: 90 });
    expect(transaction?.ledgerRows).toEqual([
      { tab: "Ledger", row: 2 },
      { tab: "vledger", row: 2 },
    ]);
  });

  test("identical rows within one ledger stay separate, and pair up one-to-one across ledgers", () => {
    const result = transactionsFromLedgers({
      ledgers: [
        martinLedger([row(TZATZIKI, "-90"), row(TZATZIKI, "-90")]),
        vibekeLedger([row(TZATZIKI, "-90")]),
      ],
      categories: CATEGORIES,
    });

    expect(result.transactions.map((transaction) => transaction.shares)).toEqual([
      { martin: 90, vibeke: 90 },
      { martin: 90, joint: 90 },
    ]);
    expect(new Set(result.transactions.map((transaction) => transaction.id)).size).toBe(2);
  });

  test("each scope sees its own share, and the all scope counts a joint row once", () => {
    const result = transactionsFromLedgers({
      ledgers: [
        martinLedger([
          row(TZATZIKI, "-90"),
          row(["Lønkonto", "01/09/2025", "Bog", "-200", ""], ""),
        ]),
        vibekeLedger([row(TZATZIKI, "-60")]),
      ],
      categories: CATEGORIES,
    });
    const amounts = (scope: "martin" | "vibeke" | "all") =>
      result.transactions.map((transaction) => amountInScope(transaction, scope));

    expect(amounts("martin")).toEqual([90, 200]);
    expect(amounts("vibeke")).toEqual([60, undefined]);
    expect(amounts("all")).toEqual([180, 200]);
  });

  test("reports the owners whose ledgers use each account", () => {
    const result = transactionsFromLedgers({
      ledgers: [
        martinLedger([
          row(TZATZIKI, "-90"),
          row(["Lønkonto", "01/09/2025", "Bog", "-200", ""], ""),
        ]),
        vibekeLedger([row(TZATZIKI, "-90")]),
      ],
      categories: CATEGORIES,
    });
    expect(result.accountOwners).toEqual(
      new Map([
        ["Fælleskonto", new Set(["martin", "vibeke"])],
        ["Lønkonto", new Set(["martin"])],
      ]),
    );
  });
});
