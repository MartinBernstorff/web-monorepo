import { derivedBudgetChanges, inputsById } from "../model/derivation.ts";
import {
  AccountSchema,
  BudgetLineSchema,
  CategorySchema,
  InputSchema,
  JointTransferSchema,
  OwnerSchema,
  TransactionSchema,
  PersonSchema,
} from "../model/schemas.ts";
import type { AccountKind, Category, CategoryType, Horizon, Owner } from "../model/schemas.ts";

type Generator =
  | { kind: "fixed" }
  | { kind: "salary" }
  | { kind: "frequent"; perMonth: number }
  | { kind: "lumpy"; perYear: number };

const TRANSFER_ROUNDING = 100;

type SampleBucket = readonly [budget: number, average: number, generator: Generator];

type SampleCategory = readonly [
  name: string,
  parent: string,
  type: CategoryType,
  horizon: Horizon,
  merchants: readonly string[],
  buckets: Partial<Record<Owner, SampleBucket>>,
];

const fixed: Generator = { kind: "fixed" };
const salary: Generator = { kind: "salary" };
const frequent = (perMonth: number): Generator => ({ kind: "frequent", perMonth });
const lumpy = (perYear: number): Generator => ({ kind: "lumpy", perYear });

const SAMPLE_CATEGORIES: readonly SampleCategory[] = [
  [
    "Realkreditsafdrag",
    "Hjemsafdrag",
    "debt",
    "1m",
    ["Totalkredit"],
    { joint: [6200, 6146, fixed] },
  ],
  [
    "Banklånsafdrag",
    "Hjemsafdrag",
    "debt",
    "1m",
    ["Danske Bank lån"],
    { joint: [1000, 1000, fixed] },
  ],
  [
    "Realkreditsrenter",
    "Hjemshusleje",
    "fixed",
    "1m",
    ["Totalkredit"],
    { joint: [6200, 6212, fixed] },
  ],
  [
    "Ejerforening",
    "Hjemshusleje",
    "fixed",
    "1m",
    ["E/F Holme Byvej"],
    { joint: [2700, 2630, fixed] },
  ],
  [
    "Hjem",
    "Hjemudgift",
    "variable",
    "3m",
    ["IKEA", "Jysk", "Bauhaus", "Søstrene Grene", "Silvan"],
    { joint: [1200, 1250, frequent(3)] },
  ],
  ["Internet", "Hjemudgift", "fixed", "1m", ["Hiper"], { joint: [200, 199, fixed] }],
  ["Strøm", "Hjemudgift", "variable", "1y", ["Andel Energi"], { joint: [400, 420, lumpy(4)] }],
  ["Rengøring", "Hjemudgift", "variable", "3m", ["Helpling"], { joint: [450, 424, frequent(1)] }],
  [
    "Dagligvarer",
    "Mad",
    "variable",
    "1w",
    ["Netto", "Rema 1000", "Føtex", "Lidl", "Meny"],
    {
      joint: [2900, 3150, frequent(16)],
      martin: [0, 120, frequent(2)],
      vibeke: [0, 90, frequent(2)],
    },
  ],
  [
    "Snacks (usundt)",
    "Mad",
    "variable",
    "1m",
    ["7-Eleven", "Lagkagehuset", "Netto"],
    { martin: [300, 110, frequent(6)] },
  ],
  [
    "Take-away",
    "Mad",
    "variable",
    "1m",
    ["Wolt", "Just Eat", "Sunset Boulevard"],
    { martin: [700, 820, frequent(5)], vibeke: [500, 470, frequent(4)] },
  ],
  [
    "Læring",
    "Competence",
    "variable",
    "6m",
    ["Saxo", "Audible", "Coursera"],
    { martin: [150, 118, frequent(0.6)] },
  ],
  [
    "Transport (blandet)",
    "Competence",
    "variable",
    "3m",
    ["Rejsekort", "DSB"],
    { martin: [200, 235, frequent(4)], vibeke: [400, 380, frequent(4)] },
  ],
  [
    "Misc.",
    "Misc.",
    "variable",
    "3m",
    ["Normal", "Flying Tiger"],
    { martin: [100, 62, frequent(1)] },
  ],
  [
    "Telefon",
    "Misc.",
    "variable",
    "2y",
    ["3 Mobil", "Apple Store", "Telmore"],
    { martin: [60, 75, lumpy(0.5)], vibeke: [150, 149, fixed] },
  ],
  [
    "Oplevelser",
    "Oplevelser",
    "variable",
    "3m",
    ["Tivoli", "Billetlugen", "Experimentarium"],
    { joint: [900, 930, frequent(2)] },
  ],
  [
    "Månedsopsparing",
    "Opsparing",
    "saving",
    "1m",
    ["Til opsparing"],
    { martin: [4000, 4084, fixed], vibeke: [3000, 3000, fixed] },
  ],
  [
    "Computer",
    "Produktivitet",
    "variable",
    "1y",
    ["Apple", "Proshop", "Komplett"],
    { martin: [800, 908, lumpy(2)] },
  ],
  [
    "Software",
    "Produktivitet",
    "fixed",
    "3m",
    ["GitHub", "1Password", "Anthropic"],
    { martin: [200, 182, frequent(3)] },
  ],
  ["Akasse", "Sikkerhed", "fixed", "1m", ["Akademikernes A-kasse"], { martin: [400, 388, fixed] }],
  ["Fagforening", "Sikkerhed", "fixed", "1y", ["DM"], { martin: [150, 52, lumpy(4)] }],
  ["Indboforsikring", "Sikkerhed", "fixed", "1y", ["Tryg"], { joint: [176, 164, lumpy(1)] }],
  [
    "Biograf",
    "Socialt",
    "variable",
    "3m",
    ["Nordisk Film Biografer"],
    { martin: [40, 48, frequent(1)] },
  ],
  [
    "Date-night",
    "Socialt",
    "variable",
    "3m",
    ["Restaurant Barr", "Bæst"],
    { joint: [300, 410, frequent(1)] },
  ],
  [
    "Drinks",
    "Socialt",
    "variable",
    "3m",
    ["Mikkeller", "Lidkoeb"],
    { martin: [75, 46, frequent(1.5)] },
  ],
  [
    "Ferier",
    "Socialt",
    "variable",
    "1y",
    ["SAS", "Airbnb", "Booking.com", "Norwegian"],
    { joint: [4200, 4808, lumpy(5)] },
  ],
  ["Frisør", "Socialt", "variable", "6m", ["Frisør Nørrebro"], { vibeke: [250, 310, lumpy(4)] }],
  ["Gaming", "Socialt", "variable", "6m", ["Steam"], { martin: [35, 34, frequent(0.5)] }],
  [
    "Gaver (familie)",
    "Socialt",
    "variable",
    "1y",
    ["Magasin", "Saxo", "Illum"],
    { martin: [300, 235, lumpy(4)] },
  ],
  [
    "Gaver (venner)",
    "Socialt",
    "variable",
    "1y",
    ["Normal", "Saxo"],
    { martin: [35, 11, frequent(0.4)] },
  ],
  [
    "Hygiejne",
    "Socialt",
    "variable",
    "3m",
    ["Matas", "Normal"],
    { martin: [250, 159, frequent(2)] },
  ],
  ["Kæledyr", "Socialt", "variable", "6m", ["Maxi Zoo"], { joint: [200, 60, frequent(0.6)] }],
  [
    "Transport (familie)",
    "Socialt",
    "variable",
    "6m",
    ["DSB"],
    { martin: [150, 112, frequent(1)] },
  ],
  ["Briller", "Sundhed", "variable", "2y", ["Synoptik"], { martin: [100, 100, lumpy(0.5)] }],
  [
    "Læge- og tandlægeregninger",
    "Sundhed",
    "variable",
    "1y",
    ["Tandlægerne Nørrebro"],
    { martin: [50, 57, lumpy(2)] },
  ],
  ["Psykolog", "Sundhed", "variable", "6m", ["Psykolog Hansen"], { martin: [600, 760, lumpy(6)] }],
  [
    "Træning",
    "Sundhed",
    "fixed",
    "1m",
    ["SATS", "Fitness World"],
    { martin: [300, 279, fixed], vibeke: [350, 349, fixed] },
  ],
  ["Cykel", "Transport", "variable", "1y", ["Cykelshoppen"], { martin: [100, 87, lumpy(3)] }],
  [
    "Beklædning",
    "Tøj",
    "variable",
    "6m",
    ["Zalando", "COS", "Uniqlo", "Arket", "Vinted"],
    { martin: [500, 371, lumpy(8)], vibeke: [600, 690, lumpy(8)] },
  ],
  [
    "Medier",
    "Underholdning",
    "fixed",
    "3m",
    ["Netflix", "Viaplay"],
    { joint: [200, 158, frequent(1)] },
  ],
  [
    "Velgørenhed",
    "Velgørenhed",
    "fixed",
    "1m",
    ["Læger uden Grænser"],
    { martin: [500, 415, fixed] },
  ],
  [
    "Løn",
    "Indtægter",
    "income",
    "1m",
    ["Lønoverførsel"],
    { martin: [24000, 24042, salary], vibeke: [22500, 22480, salary] },
  ],
  ["Renter", "Indtægter", "income", "1y", ["Renteafregning"], { martin: [0, 11, lumpy(4)] }],
  [
    "Udlæg",
    "Indtægter",
    "income",
    "3m",
    ["MobilePay Jonas", "MobilePay Sofie"],
    { martin: [300, 157, frequent(0.6)] },
  ],
  ["Overførsel", "Overførsler", "transfer", "1m", ["Overførsel"], {}],
  [
    "Bil",
    "Transport",
    "variable",
    "3m",
    ["Clever", "Tryg", "Motorstyrelsen", "Tesla Service"],
    { joint: [1450, 1500, frequent(3)] },
  ],
];

type SampleAccount = {
  id: string;
  name: string;
  owner: Owner;
  kind: AccountKind;
  balance: number;
  savingsFrom?: string;
  paydownCategory?: string;
};

const SAMPLE_ACCOUNTS: readonly SampleAccount[] = [
  { id: "lon", name: "Lønkonto (Martin)", owner: "martin", kind: "liquid", balance: 48_300 },
  { id: "vlon", name: "Lønkonto (Vibeke)", owner: "vibeke", kind: "liquid", balance: 31_200 },
  { id: "faelles", name: "Fælleskonto", owner: "joint", kind: "liquid", balance: 21_800 },
  { id: "budget", name: "Budgetkonto", owner: "joint", kind: "liquid", balance: 14_200 },
  {
    id: "depot",
    name: "Aktiedepot",
    owner: "martin",
    kind: "asset",
    balance: 412_000,
    savingsFrom: "lon",
  },
  {
    id: "vdepot",
    name: "Opsparing (Vibeke)",
    owner: "vibeke",
    kind: "asset",
    balance: 186_000,
    savingsFrom: "vlon",
  },
  { id: "bolig", name: "Bolig (vurdering)", owner: "joint", kind: "asset", balance: 3_350_000 },
  {
    id: "realkredit",
    name: "Realkreditlån",
    owner: "joint",
    kind: "debt",
    balance: -2_240_000,
    paydownCategory: "Realkreditsafdrag",
  },
  {
    id: "bank",
    name: "Banklån",
    owner: "joint",
    kind: "debt",
    balance: -160_000,
    paydownCategory: "Banklånsafdrag",
  },
];

const DEFAULT_ACCOUNT = {
  martin: "lon",
  vibeke: "vlon",
  joint: "faelles",
} as const satisfies Record<Owner, string>;

const UNCATEGORIZED_RECENT = [
  ["Wolt", 214, "lon"],
  ["Netto", 387, "faelles"],
  ["MobilePay Jonas", 150, "lon"],
  ["Matas", 129, "vlon"],
  ["Amazon.de", 649, "lon"],
  ["Rema 1000", 241, "faelles"],
  ["Steam", 119, "lon"],
  ["Mikkeller", 168, "lon"],
  ["DSB", 312, "vlon"],
  ["Zalando", 899, "vlon"],
  ["Apple Store", 2499, "lon"],
  ["Føtex", 455, "faelles"],
  ["Just Eat", 189, "vlon"],
  ["Normal", 76, "lon"],
] as const;

const DAY_MS = 86_400_000;

export const SAMPLE_TODAY = new Date(2026, 11, 7);

const SAMPLE_INPUTS = [
  { id: "car-km", name: "Car km", value: 12_000, unit: "km/year" },
  { id: "car-consumption", name: "Car consumption", value: 0.18, unit: "kWh/km" },
  { id: "home-charging-share", name: "Home charging share", value: 0.8, unit: "" },
  { id: "electricity-price", name: "Electricity price", value: 2.5, unit: "kr/kWh" },
  { id: "house-electricity", name: "House electricity", value: 1800, unit: "kWh/year" },
].map(({ id, name, value, unit }) =>
  InputSchema.parse({ id, name, definition: { kind: "entered", value, unit } }),
);

const input = (inputId: string) => ({ kind: "input", inputId });
const constant = (value: number, unit: string) => ({ kind: "constant", value, unit });
const times = (...operands: object[]) =>
  operands.reduce((left, right) => ({ kind: "binary", operator: "multiply", left, right }));

const SAMPLE_COMPUTED_INPUTS = [
  InputSchema.parse({
    id: "car-kwh",
    name: "Car kWh",
    definition: { kind: "computed", formula: times(input("car-km"), input("car-consumption")) },
  }),
];

const SAMPLE_LINES: Record<string, readonly (readonly [name: string, formula: object])[]> = {
  Bil: [
    [
      "Home charging",
      times(input("car-kwh"), input("home-charging-share"), input("electricity-price")),
    ],
    ["Public charging", times(input("car-kwh"), constant(0.2, ""), constant(4.5, "kr/kWh"))],
    ["Insurance", constant(6800, "kr/year")],
    ["Green tax", constant(340, "kr/quarter")],
    ["Service", constant(3000, "kr/year")],
  ],
  Strøm: [
    ["Usage", times(input("house-electricity"), input("electricity-price"))],
    ["Grid subscription", constant(39, "kr/month")],
  ],
};

function sampleDerivations(plainCategories: readonly Category[]) {
  const inputs = [...SAMPLE_INPUTS, ...SAMPLE_COMPUTED_INPUTS];
  const budgetLines = plainCategories.flatMap((category) =>
    (SAMPLE_LINES[category.name] ?? []).map(([name, formula], order) =>
      BudgetLineSchema.parse({
        id: `${category.id}-line${order}`,
        categoryId: category.id,
        name,
        order,
        formula,
      }),
    ),
  );
  const derived = plainCategories.map((category) =>
    category.name in SAMPLE_LINES ? { ...category, derivedSplit: 0.5 } : category,
  );
  const changes = new Map(
    derivedBudgetChanges({
      categories: CategorySchema.array().parse(derived),
      lines: budgetLines,
      inputs: inputsById(inputs),
    }).map((change) => [change.key, change.after]),
  );
  const categories = CategorySchema.array().parse(
    derived.map((category) => Object.assign(category, changes.get(category.id))),
  );
  return { categories, inputs, budgetLines };
}

function seededRandom(initialSeed: number) {
  let seed = initialSeed;
  return () => {
    seed = Math.trunc(seed + 0x6d_2b_79_f5);
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function createSampleData(today: Date = SAMPLE_TODAY) {
  const random = seededRandom(42);
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  const jitter = (value: number, spread: number) => value * (1 - spread + random() * spread * 2);
  const start = new Date(today.getTime() - 730 * DAY_MS);

  const plainCategories = SAMPLE_CATEGORIES.map(([name, parent, type, horizon, , buckets], index) =>
    CategorySchema.parse({
      id: `c${index}`,
      name,
      parent,
      type,
      horizon,
      budgets: {
        martin: (buckets.martin?.[0] ?? 0) + Math.ceil((buckets.joint?.[0] ?? 0) / 2),
        vibeke: (buckets.vibeke?.[0] ?? 0) + Math.floor((buckets.joint?.[0] ?? 0) / 2),
      },
      sheetOrder: index,
    }),
  );
  const { categories, inputs, budgetLines } = sampleDerivations(plainCategories);

  const rawTransactions: {
    date: Date;
    description: string;
    amount: number;
    categoryId: string | null;
    accountId: string;
    counterpartAccountId: string | null;
  }[] = [];
  const addTransaction = (
    date: Date,
    description: string,
    amount: number,
    categoryId: string | null,
    accountId: string,
    counterpartAccountId: string | null = null,
  ) => {
    if (date > today || date < start) {
      return;
    }
    rawTransactions.push({
      date,
      description,
      amount: Math.round(amount),
      categoryId,
      accountId,
      counterpartAccountId,
    });
  };

  SAMPLE_CATEGORIES.forEach(([, , type, , merchants, buckets], index) => {
    const categoryId = `c${index}`;
    for (const owner of OwnerSchema.options) {
      const bucket = buckets[owner];
      if (bucket === undefined) {
        continue;
      }
      const [, average, generator] = bucket;
      const amount = type === "income" ? -average : average;
      const accountId =
        owner === "joint" && (type === "fixed" || type === "debt")
          ? "budget"
          : DEFAULT_ACCOUNT[owner];
      const merchant = () =>
        (merchants.length > 2
          ? pick(merchants)
          : merchants[owner === "vibeke" ? merchants.length - 1 : 0]) ?? "";
      switch (generator.kind) {
        case "fixed":
        case "salary": {
          for (let monthsBack = 0; monthsBack < 25; monthsBack += 1) {
            const day = generator.kind === "salary" ? 28 : 1 + (index % 4);
            addTransaction(
              new Date(today.getFullYear(), today.getMonth() - monthsBack, day),
              merchant(),
              amount,
              categoryId,
              accountId,
            );
          }
          break;
        }
        case "frequent": {
          const count = Math.round(generator.perMonth * 24);
          for (let k = 0; k < count; k += 1) {
            addTransaction(
              new Date(start.getTime() + random() * 730 * DAY_MS),
              merchant(),
              jitter(amount / generator.perMonth, 0.6),
              categoryId,
              accountId,
            );
          }
          break;
        }
        case "lumpy": {
          const total = Math.max(1, Math.round(generator.perYear * 2));
          for (let k = 0; k < total; k += 1) {
            addTransaction(
              new Date(start.getTime() + ((k + 0.2 + random() * 0.6) / total) * 730 * DAY_MS),
              merchant(),
              jitter((amount * 12) / generator.perYear, 0.35),
              categoryId,
              accountId,
            );
          }
          break;
        }
      }
    }
  });

  const jointBudget = (types: readonly CategoryType[]) =>
    SAMPLE_CATEGORIES.filter(([, , type]) => types.includes(type)).reduce(
      (sum, [, , , , , buckets]) => sum + (buckets.joint?.[0] ?? 0),
      0,
    );
  const eachTransfer =
    Math.ceil(jointBudget(["fixed", "variable", "saving", "debt"]) / 2 / TRANSFER_ROUNDING) *
    TRANSFER_ROUNDING;
  const toBudgetAccount = jointBudget(["fixed", "debt"]);
  const transferId = `c${SAMPLE_CATEGORIES.length - 1}`;
  for (let monthsBack = 0; monthsBack < 25; monthsBack += 1) {
    const date = new Date(today.getFullYear(), today.getMonth() - monthsBack, 1);
    addTransaction(date, "Til Fælleskonto", eachTransfer, transferId, "lon", "faelles");
    addTransaction(date, "Fra Martin", -eachTransfer, transferId, "faelles", "lon");
    addTransaction(date, "Til Fælleskonto", eachTransfer, transferId, "vlon", "faelles");
    addTransaction(date, "Fra Vibeke", -eachTransfer, transferId, "faelles", "vlon");
    addTransaction(date, "Til Budgetkonto", toBudgetAccount, transferId, "faelles", "budget");
    addTransaction(date, "Fra Fælleskonto", -toBudgetAccount, transferId, "budget", "faelles");
  }
  UNCATEGORIZED_RECENT.forEach(([description, amount, accountId], index) => {
    addTransaction(
      new Date(today.getTime() - (index * 3.7 + 1) * DAY_MS),
      description,
      amount,
      null,
      accountId,
    );
  });

  const ownerByAccount = new Map(SAMPLE_ACCOUNTS.map((account) => [account.id, account.owner]));
  const transactions = rawTransactions.map((transaction, index) =>
    TransactionSchema.parse({
      ...transaction,
      id: `t${1000 + index}`,
      date: isoDate(transaction.date),
      shares: { [ownerByAccount.get(transaction.accountId) ?? "joint"]: transaction.amount },
    }),
  );

  return {
    categories,
    inputs,
    budgetLines,
    accounts: SAMPLE_ACCOUNTS.map(({ savingsFrom, paydownCategory, ...account }) =>
      AccountSchema.parse({
        ...account,
        savingsFromAccountId: savingsFrom ?? null,
        paydownCategoryId:
          categories.find((category) => category.name === paydownCategory)?.id ?? null,
      }),
    ),
    transactions,
    jointTransfers: PersonSchema.options.map((owner) =>
      JointTransferSchema.parse({ owner, monthlyAmount: eachTransfer }),
    ),
  };
}
