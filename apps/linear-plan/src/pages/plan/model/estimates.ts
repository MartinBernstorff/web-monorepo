import { EstimateSchema } from "../../../shared/api/index.ts";
import type { Estimate, Team } from "../../../shared/api/index.ts";

const SCALES = {
  exponential: { base: [1, 2, 4, 8, 16], extended: [32, 64] },
  fibonacci: { base: [1, 2, 3, 5, 8], extended: [13, 21] },
  linear: { base: [1, 2, 3, 4, 5], extended: [6, 7, 8, 9, 10] },
  tShirt: { base: [1, 2, 3, 5, 8], extended: [13, 21] },
} as const;

const T_SHIRT_SIZES = new Map([
  [0, "None"],
  [1, "XS"],
  [2, "S"],
  [3, "M"],
  [5, "L"],
  [8, "XL"],
  [13, "XXL"],
  [21, "XXXL"],
]);

type EstimationScale = Pick<Team, "estimationType" | "estimationAllowZero" | "estimationExtended">;

export function estimateOptions(team: EstimationScale): Estimate[] {
  if (team.estimationType === "notUsed") {
    return [];
  }
  const scale = SCALES[team.estimationType];
  return [
    ...(team.estimationAllowZero ? [0] : []),
    ...scale.base,
    ...(team.estimationExtended ? scale.extended : []),
  ].map((value) => EstimateSchema.parse(value));
}

export function estimateLabel(team: EstimationScale | undefined, estimate: Estimate) {
  if (team?.estimationType === "tShirt") {
    return T_SHIRT_SIZES.get(estimate) ?? String(estimate);
  }
  return `${estimate} ${estimate === 1 ? "point" : "points"}`;
}
