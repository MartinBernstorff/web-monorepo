import { expect, test } from "vitest";

import { IsoDateSchema, parseDateText } from "./index.ts";

const TODAY = IsoDateSchema.parse("2026-12-08");

test.each([
  ["today", "2026-12-08"],
  ["tomorrow", "2026-12-09"],
  ["yesterday", "2026-12-07"],
  ["+1d", "2026-12-09"],
  ["-7d", "2026-12-01"],
  ["+2w", "2026-12-22"],
  ["-1mo", "2026-11-08"],
  ["+1y", "2027-12-08"],
  ["3 days ago", "2026-12-05"],
  ["last monday", "2026-12-07"],
  ["1/12", "2026-12-01"],
  ["1 dec 2025", "2025-12-01"],
])("parseDateText(%j) is %s", (text, expected) => {
  expect(parseDateText(text, TODAY)).toBe(expected);
});

test.each(["", "soon", "abc"])("parseDateText(%j) is null", (text) => {
  expect(parseDateText(text, TODAY)).toBeNull();
});
