import { expect, test } from "vitest";

import { EstimateSchema } from "../../../shared/api/index.ts";
import { estimateLabel, estimateOptions } from "./estimates.ts";

const fibonacci = {
  estimationType: "fibonacci",
  estimationAllowZero: false,
  estimationExtended: false,
} as const;

test("estimate options follow the team's scale", () => {
  expect(estimateOptions(fibonacci)).toEqual([1, 2, 3, 5, 8]);
  expect(
    estimateOptions({ ...fibonacci, estimationAllowZero: true, estimationExtended: true }),
  ).toEqual([0, 1, 2, 3, 5, 8, 13, 21]);
  expect(estimateOptions({ ...fibonacci, estimationType: "notUsed" })).toEqual([]);
});

test("t-shirt estimates show as sizes, others as points", () => {
  expect(estimateLabel({ ...fibonacci, estimationType: "tShirt" }, EstimateSchema.parse(5))).toBe(
    "L",
  );
  expect(estimateLabel(fibonacci, EstimateSchema.parse(1))).toBe("1 point");
  expect(estimateLabel(undefined, EstimateSchema.parse(3))).toBe("3 points");
});
