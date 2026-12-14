import { describe, expect, test } from "vitest";

import { ScenarioSchema } from "../model/scenario.ts";
import { IsoDateSchema } from "../model/schemas.ts";
import { createSampleData } from "./sample-data.ts";
import { categoriesFromMonthlyRows, parseKroner } from "./monthly-tab.ts";
import {
  accountsTable,
  budgetLinesTable,
  categoriesTable,
  inputsTable,
  jointTransfersTable,
  parseTableRows,
  scenariosTable,
} from "./sheet-tables.ts";
import type { SheetTable } from "./sheet-tables.ts";

const MONTHLY_EXPORT_ROWS = [
  ["Expenses", "", "", " Budget", " Overkategori", "1 mth. avg."],
  ["Months in period", "", "", "", "", "1"],
  ["Banklånsafdrag", "", "", " kr -   ", "    Hjemsafdrag"],
  ["Realkreditsrenter", "", "6212,333333", " kr -   ", "    Hjemshusleje", ""],
  ["Husleje", "", "", " kr 5.000 ", "    Hjemshusleje"],
  ["Flytningsomkostninger", "", "", " x", "    Hjemudgift"],
  ["Dagligvarer", "", "", " kr 1.700 ", " Mad", " kr -   "],
  ["Månedsopsparing", "", "4000", " kr 20.000 ", " Opsparing"],
  ["Forsikringer", "", "", "", " Sikkerhed"],
  ["Dagligvarer", "", "", "", ""],
  ["Løn", "", "", " kr -40.900,00 ", ""],
  ["", " kr -   ", " ", "", "", " "],
];

function roundTrip<Row, Key extends string>(table: SheetTable<Row, Key>, rows: readonly Row[]) {
  const sheet = [table.headers, ...rows.map((row) => table.toCells(row).map(String))];
  return parseTableRows(table, sheet);
}

describe("Monthly tab", () => {
  test.each([
    [" kr 1.700 ", 1700],
    [" kr -   ", 0],
    [" kr -40.900,00 ", -40_900],
    [" kr -500 ", -500],
    ["6212,333333", 6212],
    ["2300", 2300],
    [" x", 0],
    ["", 0],
  ])("parses %j as %i kr", (cell, expected) => {
    expect(parseKroner(cell)).toBe(expected);
  });

  test("seeds categories, parents and budgets from the export rows", () => {
    const categories = categoriesFromMonthlyRows(MONTHLY_EXPORT_ROWS);

    expect(
      categories.map(({ id, name, parent, type, budgets, sheetOrder }) => ({
        id,
        name,
        parent,
        type,
        martin: budgets.martin,
        sheetOrder,
      })),
    ).toEqual([
      {
        id: "banklånsafdrag",
        name: "Banklånsafdrag",
        parent: "Hjemsafdrag",
        type: "debt",
        martin: 0,
        sheetOrder: 0,
      },
      {
        id: "realkreditsrenter",
        name: "Realkreditsrenter",
        parent: "Hjemshusleje",
        type: "fixed",
        martin: 0,
        sheetOrder: 1,
      },
      {
        id: "husleje",
        name: "Husleje",
        parent: "Hjemshusleje",
        type: "fixed",
        martin: 5000,
        sheetOrder: 2,
      },
      {
        id: "flytningsomkostninger",
        name: "Flytningsomkostninger",
        parent: "Hjemudgift",
        type: "variable",
        martin: 0,
        sheetOrder: 3,
      },
      {
        id: "dagligvarer",
        name: "Dagligvarer",
        parent: "Mad",
        type: "variable",
        martin: 1700,
        sheetOrder: 4,
      },
      {
        id: "månedsopsparing",
        name: "Månedsopsparing",
        parent: "Opsparing",
        type: "saving",
        martin: 20_000,
        sheetOrder: 5,
      },
      {
        id: "forsikringer",
        name: "Forsikringer",
        parent: "Sikkerhed",
        type: "variable",
        martin: 0,
        sheetOrder: 6,
      },
      { id: "løn", name: "Løn", parent: "Andet", type: "income", martin: 40_900, sheetOrder: 7 },
    ]);
  });
});

describe("app tables", () => {
  const sample = createSampleData();

  test("rows survive a round trip through sheet cells", () => {
    expect(roundTrip(accountsTable, sample.accounts)).toMatchObject({
      rows: sample.accounts,
      skipped: [],
    });
    const categories = sample.categories.map((category, index) => ({
      ...category,
      archived: index === 0,
      lastReviewed: IsoDateSchema.parse("2026-12-10"),
    }));
    expect(roundTrip(categoriesTable, categories)).toMatchObject({
      rows: categories,
      skipped: [],
    });
    expect(roundTrip(jointTransfersTable, sample.jointTransfers)).toMatchObject({
      rows: sample.jointTransfers,
      skipped: [],
    });
    expect(roundTrip(inputsTable, sample.inputs)).toMatchObject({
      rows: sample.inputs,
      skipped: [],
    });
    expect(roundTrip(budgetLinesTable, sample.budgetLines)).toMatchObject({
      rows: sample.budgetLines,
      skipped: [],
    });
    const scenarios = [
      ScenarioSchema.parse({
        id: "kid",
        name: "Kid",
        color: "orange",
        overrides: {
          groceries: { kind: "change", amounts: { martin: 400, vibeke: -200 } },
          travel: { kind: "remove" },
        },
        inputs: { "car-km": { kind: "entered", value: 1500, unit: "km/month" } },
        categories: [
          {
            id: "daycare",
            name: "Daycare",
            parent: "Kids",
            type: "fixed",
            budgets: { martin: 1700, vibeke: 1700 },
            derivedSplit: 0.5,
            lines: [
              {
                id: "fee",
                categoryId: "daycare",
                name: "Fee",
                order: 0,
                formula: { kind: "constant", value: 3400, unit: "kr/month" },
              },
            ],
          },
        ],
      }),
    ];
    expect(roundTrip(scenariosTable, scenarios)).toMatchObject({ rows: scenarios, skipped: [] });
  });

  test("a scenario row from before input changes reads as changing no inputs", () => {
    const { rows } = parseTableRows(scenariosTable, [
      ["id", "name", "color", "overrides", "categories"],
      ["kid", "Kid", "orange", "{}", "[]"],
    ]);

    expect(rows).toMatchObject([{ id: "kid", inputs: {}, categories: [] }]);
  });

  test("a formula cell that isn't a formula skips its row", () => {
    const result = parseTableRows(budgetLinesTable, [
      budgetLinesTable.headers,
      ["l1", "car", "Insurance", "0", "6800 kr/year"],
    ]);

    expect(result.rows).toEqual([]);
    expect(result.skipped).toMatchObject([
      { row: 2, reason: "unreadable", cells: [{ column: "formula", value: "6800 kr/year" }] },
    ]);
  });

  test("a legacy joint budget is split between Martin and Vibeke, and written back blank", () => {
    const { rows } = parseTableRows(categoriesTable, [
      categoriesTable.headers,
      ["c1", "Strøm", "Hjemudgift", "variable", "1m", "100", "200", "301", "0"],
    ]);

    expect(rows.map((category) => category.budgets)).toEqual([{ martin: 251, vibeke: 350 }]);
    expect(rows.map((category) => category.archived)).toEqual([false]);
    expect(rows.map((category) => category.lastReviewed)).toEqual([undefined]);
    expect(rows.map((category) => categoriesTable.toCells(category)[7])).toEqual([""]);
  });

  test("empty optional cells read back as null", () => {
    const [account] = parseTableRows(accountsTable, [
      accountsTable.headers,
      ["lon", "Lønkonto", "martin", "liquid", "48300", "", ""],
    ]).rows;

    expect(account).toMatchObject({ savingsFromAccountId: null, paydownCategoryId: null });
  });

  test("blank rows are ignored and invalid rows are reported by row and column, not imported", () => {
    const result = parseTableRows(accountsTable, [
      accountsTable.headers,
      ["lon", "Lønkonto", "martin", "liquid", "48300"],
      ["", "", ""],
      ["bad", "Mystery", "somebody", "liquid", "1"],
      ["nobalance", "No balance", "joint", "asset", ""],
    ]);

    expect(result.rows.map((account) => account.id)).toEqual(["lon"]);
    expect(result.skipped).toEqual([
      {
        tab: accountsTable.title,
        row: 4,
        reason: "unreadable",
        cells: [{ column: "owner", value: "somebody" }],
      },
      {
        tab: accountsTable.title,
        row: 5,
        reason: "unreadable",
        cells: [{ column: "balance", value: "" }],
      },
    ]);
  });
});
