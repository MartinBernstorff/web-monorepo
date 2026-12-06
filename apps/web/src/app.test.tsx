import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { App } from "./app.tsx";

test("App renders the ui-lib Greeting", () => {
  render(<App />);
  expect(screen.getByText("Hello, web!")).toBeDefined();
});
