import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { App } from "./app.tsx";

test("App renders ui-lib components", () => {
  render(<App />);
  expect(screen.getByText("Hello, web!")).toBeDefined();
  expect(screen.getByRole("button", { name: /clicked 0 times/iu })).toBeDefined();
});
