import { expect, test } from "vitest";

import { VisitorNameSchema } from "./visitor-name.ts";

test("VisitorNameSchema rejects blank names", () => {
  expect(VisitorNameSchema.safeParse("   ").success).toBe(false);
});

test("VisitorNameSchema trims names", () => {
  expect(VisitorNameSchema.parse(" web ")).toBe("web");
});
