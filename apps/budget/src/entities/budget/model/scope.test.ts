import { expect, test } from "vitest";

import { nextScope, ownerWeight } from "./scope.ts";
import type { Owner, Scope } from "./schemas.ts";

test.each<[Scope, Owner, number]>([
  ["martin", "martin", 1],
  ["martin", "joint", 0.5],
  ["martin", "vibeke", 0],
  ["vibeke", "vibeke", 1],
  ["vibeke", "joint", 0.5],
  ["vibeke", "martin", 0],
  ["all", "martin", 1],
  ["all", "vibeke", 1],
  ["all", "joint", 1],
])("scope %s weighs %s by %d", (scope, owner, weight) => {
  expect(ownerWeight(owner, scope)).toBe(weight);
});

test("cycling scopes visits every scope and wraps around", () => {
  expect([nextScope("all"), nextScope("martin"), nextScope("vibeke")]).toStrictEqual([
    "martin",
    "vibeke",
    "all",
  ]);
});
