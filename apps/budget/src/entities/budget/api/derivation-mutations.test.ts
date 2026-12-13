import type { UndoableChange } from "@web-monorepo/ui-lib";
import { expect, test, vi } from "vitest";

import { MagnitudeSchema, UnitTextSchema } from "../model/schemas.ts";
import type { CategoryId } from "../model/schemas.ts";
import { createBudgetCollections, seedSampleDataIfEmpty } from "./collections.ts";
import {
  deleteInput,
  makeCategoryDerived,
  makeCategoryPlain,
  setInputFormula,
  setInputValue,
} from "./derivation-mutations.ts";
import { deleteCategory } from "./mutations.ts";
import { createSampleData } from "./sample-data.ts";

const undoables = vi.hoisted((): UndoableChange[] => []);

vi.mock(import("@web-monorepo/ui-lib"), async (importOriginal) => ({
  ...(await importOriginal()),
  runUndoable: (change: UndoableChange) => {
    undoables.push(change);
    change.apply();
  },
}));

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
  };
}

async function setup() {
  undoables.length = 0;
  const collections = createBudgetCollections({
    storage: memoryStorage(),
    storageKeyPrefix: crypto.randomUUID(),
  });
  await seedSampleDataIfEmpty(collections, createSampleData());
  const categoryNamed = (name: string) => {
    const category = [...collections.categories.values()].find((row) => row.name === name);
    if (category === undefined) {
      throw new Error(`No sample category ${name}`);
    }
    return category;
  };
  const inputNamed = (name: string) => {
    const input = [...collections.inputs.values()].find((row) => row.name === name);
    if (input === undefined) {
      throw new Error(`No sample input ${name}`);
    }
    return input;
  };
  const totalOf = (id: CategoryId) => {
    const budgets = collections.categories.get(id)?.budgets;
    return (budgets?.martin ?? Number.NaN) + (budgets?.vibeke ?? Number.NaN);
  };
  return { collections, categoryNamed, inputNamed, totalOf, lastUndo: () => undoables.at(-1) };
}

test("changing a shared input re-derives every category using it, and undo restores them", async () => {
  const { collections, categoryNamed, inputNamed, totalOf, lastUndo } = await setup();
  const car = categoryNamed("Bil");
  const electricity = categoryNamed("Strøm");
  const before = { car: totalOf(car.id), electricity: totalOf(electricity.id) };

  setInputValue({
    collections,
    input: inputNamed("Electricity price"),
    value: MagnitudeSchema.parse(5),
    unit: UnitTextSchema.parse("kr/kWh"),
  });

  expect(totalOf(car.id)).toBe(before.car + 360);
  expect(totalOf(electricity.id)).toBe(before.electricity + 375);

  lastUndo()?.revert();

  expect({ car: totalOf(car.id), electricity: totalOf(electricity.id) }).toEqual(before);
});

test("undo restores only the budgets, keeping a category edit made since", async () => {
  const { collections, categoryNamed, inputNamed, lastUndo } = await setup();
  const car = categoryNamed("Bil");
  setInputValue({
    collections,
    input: inputNamed("Electricity price"),
    value: MagnitudeSchema.parse(5),
    unit: UnitTextSchema.parse("kr/kWh"),
  });
  const undoPriceChange = lastUndo();
  collections.categories.update(car.id, (draft) => {
    draft.archived = true;
  });

  undoPriceChange?.revert();

  expect(collections.categories.get(car.id)).toMatchObject({
    archived: true,
    budgets: car.budgets,
  });
});

test("make derived keeps the budget and split; make plain keeps the derived budgets and drops the lines", async () => {
  const { collections, categoryNamed } = await setup();
  const groceries = categoryNamed("Dagligvarer");

  makeCategoryDerived({ collections, category: groceries });

  expect(collections.categories.get(groceries.id)?.budgets).toEqual(groceries.budgets);
  const lineCount = () =>
    [...collections.budgetLines.values()].filter((line) => line.categoryId === groceries.id).length;
  expect(lineCount()).toBe(1);

  const derived = categoryNamed("Dagligvarer");
  makeCategoryPlain({ collections, category: derived });

  expect(collections.categories.get(groceries.id)).toMatchObject({
    budgets: groceries.budgets,
    derivedSplit: null,
  });
  expect(lineCount()).toBe(0);
});

test("an input that something uses can't be deleted, and a formula can't make an input depend on itself", async () => {
  const { collections, inputNamed } = await setup();
  const carKm = inputNamed("Car km");

  deleteInput({ collections, input: carKm });
  expect(collections.inputs.has(carKm.id)).toBe(true);

  const carKwh = inputNamed("Car kWh");
  const problem = setInputFormula({
    collections,
    input: carKm,
    formula: [{ operation: "multiply", term: { kind: "input", inputId: carKwh.id } }],
  });
  expect(problem).toEqual({ kind: "circular", input: carKwh });
  expect(collections.inputs.get(carKm.id)).toEqual(carKm);
});

test("deleting a derived category deletes its lines, and undo brings them back", async () => {
  const { collections, categoryNamed, lastUndo } = await setup();
  const car = categoryNamed("Bil");
  const carLines = () =>
    [...collections.budgetLines.values()]
      .filter((line) => line.categoryId === car.id)
      .toSorted((a, b) => a.order - b.order)
      .map((line) => line.name);
  const lines = carLines();

  deleteCategory({ collections, category: car });
  expect(carLines()).toEqual([]);

  lastUndo()?.revert();
  expect(carLines()).toEqual(lines);
});
