import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { Greeting } from "./index.ts";

test("Greeting renders the name", () => {
  render(<Greeting name="world" />);
  expect(screen.getByText("Hello, world!")).toBeDefined();
});
