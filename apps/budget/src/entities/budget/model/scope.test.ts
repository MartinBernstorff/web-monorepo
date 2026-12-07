import { expect, test } from "vitest";

import { isOwnerInScope, nextScope } from "./scope.ts";
import type { Owner, Scope } from "./schemas.ts";

test.each<[Scope, Owner, boolean]>([
  ["martin", "martin", true],
  ["martin", "joint", false],
  ["martin", "vibeke", false],
  ["vibeke", "vibeke", true],
  ["vibeke", "joint", false],
  ["vibeke", "martin", false],
  ["all", "martin", true],
  ["all", "vibeke", true],
  ["all", "joint", true],
])("scope %s includes %s accounts: %s", (scope, owner, included) => {
  expect(isOwnerInScope(owner, scope)).toBe(included);
});

test("cycling scopes visits every scope and wraps around", () => {
  expect([nextScope("martin"), nextScope("vibeke"), nextScope("all")]).toStrictEqual([
    "vibeke",
    "all",
    "martin",
  ]);
});
