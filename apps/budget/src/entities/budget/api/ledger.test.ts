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

    expect(result.skippedRows).toEqual([]);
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
        note: "",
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

  test("a blank or unknown category is uncategorized, and unknown names are counted per name", () => {
    const result = transactionsFromLedgers({
      ledgers: [
        martinLedger([
          row(["Lønkonto", "01/09/2025", "Netto", "-50", ""], ""),
          row(["Lønkonto", "02/09/2025", "Bilka", "-60", "Groceries?"], ""),
          row(["Lønkonto", "04/09/2025", "Rema", "-80", "groceries? "], ""),
          row(["Lønkonto", "05/09/2025", "DSB", "-90", "Tog"], ""),
          row(["Lønkonto", "03/09/2025", "Café", "-70", " restaurant/EAT OUT "], ""),
        ]),
      ],
      categories: CATEGORIES,
    });
    expect(result.transactions.map((transaction) => transaction.categoryId)).toEqual([
      null,
      null,
      null,
      null,
      "restaurant",
    ]);
    expect(result.unknownCategories).toEqual([
      { name: "Groceries?", rows: 2 },
      { name: "Tog", rows: 1 },
    ]);
  });

  test("rows that don't parse are skipped with the row number and the cells that failed", () => {
    const result = transactionsFromLedgers({
      ledgers: [
        martinLedger([
          row(["", "01/09/2025", "Netto", "-50", ""], ""),
          row(["Lønkonto", "05.09.2025", "Netto", "-50", ""], ""),
          ["", "", "", "", ""],
          row(["Lønkonto", "01/09/2025", "Netto", "1.234,50", ""], "#N/A"),
        ]),
      ],
      categories: CATEGORIES,
    });
    expect(result.transactions).toEqual([]);
    expect(result.skippedRows).toEqual([
      { tab: "Ledger", row: 2, reason: "unreadable", cells: [{ column: "Konto", value: "" }] },
      {
        tab: "Ledger",
        row: 3,
        reason: "unreadable",
        cells: [{ column: "Date", value: "05.09.2025" }],
      },
      {
        tab: "Ledger",
        row: 5,
        reason: "unreadable",
        cells: [
          { column: "Amount", value: "1.234,50" },
          { column: "Beløb for mig", value: "#N/A" },
        ],
      },
    ]);
  });

  test("a joint ledger's rows are joint, minus the shares in personal ledgers", () => {
    const jointHeader = HEADER.filter((header) => header !== "Beløb for mig");
    const result = transactionsFromLedgers({
      ledgers: [
        {
          tab: { title: SheetTitleSchema.parse("Fælles"), owner: "joint" as const },
          rows: [jointHeader, TZATZIKI, ["Fælleskonto", "01/09/2025", "Husleje", "-9000", ""]],
        },
        martinLedger([row(TZATZIKI, "-90")]),
      ],
      categories: CATEGORIES,
    });

    expect(result.transactions.map((transaction) => transaction.shares)).toEqual([
      { martin: 90, joint: 90 },
      { joint: 9000 },
    ]);
    expect(result.accountOwners).toEqual(new Map([["Fælleskonto", new Set(["joint", "martin"])]]));
  });

  test("a personal ledger without Beløb for mig is rejected", () => {
    expect(() =>
      transactionsFromLedgers({
        ledgers: [
          {
            tab: { title: SheetTitleSchema.parse("Ledger"), owner: "martin" as const },
            rows: [HEADER.filter((header) => header !== "Beløb for mig")],
          },
        ],
        categories: CATEGORIES,
      }),
    ).toThrow("Beløb for mig");
  });

  test("a row in both ledgers is one transaction with both people's shares and the first note", () => {
    const result = transactionsFromLedgers({
      ledgers: [
        martinLedger([row(TZATZIKI, "-90")]),
        vibekeLedger([[...TZATZIKI, "", "", " Birthday ", "-90"]]),
      ],
      categories: CATEGORIES,
    });

    expect(result.transactions).toHaveLength(1);
    const [transaction] = result.transactions;
    expect(transaction?.shares).toEqual({ martin: 90, vibeke: 90 });
    expect(transaction?.note).toBe("Birthday");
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

  test("each person sees their own share plus half the unclaimed rest, and the all scope counts a joint row once", () => {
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

    expect(amounts("martin")).toEqual([105, 200]);
    expect(amounts("vibeke")).toEqual([75, undefined]);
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
