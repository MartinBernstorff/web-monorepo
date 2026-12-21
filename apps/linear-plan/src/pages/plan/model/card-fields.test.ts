import { expect, test } from "vitest";

import { DEFAULT_CARD_FIELDS } from "../../../shared/config/index.ts";
import { cardHeight, toggleCardField } from "./card-fields.ts";

test("toggling card fields keeps them in a fixed order", () => {
  expect(toggleCardField(["labels", "status"], "priority")).toEqual([
    "status",
    "priority",
    "labels",
  ]);
  expect(toggleCardField(["status", "priority"], "status")).toEqual(["priority"]);
});

test("cards grow by one row per three detail fields, and for the description", () => {
  const base = cardHeight(DEFAULT_CARD_FIELDS);
  const oneRow = cardHeight([...DEFAULT_CARD_FIELDS, "milestone", "estimate", "dueDate"]);
  const twoRows = cardHeight([...DEFAULT_CARD_FIELDS, "milestone", "estimate", "dueDate", "cycle"]);

  expect(oneRow).toBeGreaterThan(base);
  expect(twoRows).toBeGreaterThan(oneRow);
  expect(cardHeight([...DEFAULT_CARD_FIELDS, "description"])).toBeGreaterThan(base);
  expect(cardHeight(["status"])).toBeLessThan(base);
});
