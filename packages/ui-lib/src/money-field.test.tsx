import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test, vi } from "vitest";

import { MoneyField, formatDkkInput, parseDkkInput } from "./index.ts";

test.each([
  ["2900", 2900],
  ["2.900", 2900],
  ["1.234.567", 1234567],
  ["2 900 kr", 2900],
  ["kr. 2.900", 2900],
  ["-150", -150],
  ["−150", -150],
  ["1.234,50", 1235],
  ["12,4", 12],
  ["-0", 0],
  ["0", 0],
])("parseDkkInput(%j) is %d", (text, expected) => {
  expect(parseDkkInput(text)).toBe(expected);
});

test.each(["", "abc", "1.5", "12.34", "1,2,3", "--5", "5-"])(
  "parseDkkInput(%j) is null",
  (text) => {
    expect(parseDkkInput(text)).toBeNull();
  },
);

test.each([
  [2900, "2.900"],
  [-1234567, "-1.234.567"],
  [12.6, "13"],
  [0, "0"],
])("formatDkkInput(%d) is %j and parses back", (value, expected) => {
  expect(formatDkkInput(value)).toBe(expected);
  expect(parseDkkInput(expected)).toBe(Math.round(value));
});

function ControlledMoneyField({ onValueChange }: { onValueChange: (value: number) => void }) {
  const [value, setValue] = useState(2900);
  return (
    <MoneyField
      aria-label="Budget"
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onValueChange(next);
      }}
    />
  );
}

test("commits a parsed value once on Enter, and shows it formatted", async () => {
  const user = userEvent.setup();
  const onValueChange = vi.fn<(value: number) => void>();
  render(<ControlledMoneyField onValueChange={onValueChange} />);
  const field = screen.getByRole("textbox", { name: "Budget" });

  await user.click(field);
  await user.keyboard("3100{Enter}");
  await user.tab();

  expect(onValueChange).toHaveBeenCalledExactlyOnceWith(3100);
  expect(field).toHaveProperty("value", "3.100");
});

test("Escape and unparseable input keep the old value", async () => {
  const user = userEvent.setup();
  const onValueChange = vi.fn<(value: number) => void>();
  render(<ControlledMoneyField onValueChange={onValueChange} />);
  const field = screen.getByRole("textbox", { name: "Budget" });

  await user.click(field);
  await user.keyboard("3100{Escape}");
  expect(field).toHaveProperty("value", "2.900");

  await user.click(field);
  await user.keyboard("lots{Enter}");
  expect(field).toHaveProperty("value", "2.900");
  expect(onValueChange).not.toHaveBeenCalled();
});
