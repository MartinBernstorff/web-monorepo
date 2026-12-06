import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { Greeting, PersonNameSchema } from "./index.ts";

test("Greeting renders the name", () => {
  render(<Greeting name={PersonNameSchema.parse("world")} />);
  expect(screen.getByText("Hello, world!")).toBeDefined();
});

test("PersonNameSchema rejects blank names", () => {
  expect(PersonNameSchema.safeParse("   ").success).toBe(false);
});

test("PersonNameSchema trims names", () => {
  expect(PersonNameSchema.parse(" web ")).toBe("web");
});
