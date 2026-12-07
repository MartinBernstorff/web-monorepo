import { expect, test } from "vitest";

import { readDataSource } from "./data-source.ts";

test.each([
  ["missing", null],
  ["corrupt JSON", "{not json"],
  ["an unknown shape", JSON.stringify({ kind: "sheet" })],
])("falls back to sample data when the stored source is %s", (_, stored) => {
  const storage = { getItem: () => stored, setItem: () => {} };

  expect(readDataSource(storage)).toEqual({ kind: "sample" });
});
