import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test } from "vitest";

import { SelectCombobox } from "./index.ts";

const FRUITS = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "blueberry", label: "Blueberry" },
] as const;

function FruitPicker() {
  const [fruit, setFruit] = useState<(typeof FRUITS)[number]["value"]>("apple");
  return (
    <SelectCombobox aria-label="Fruit" options={FRUITS} value={fruit} onValueChange={setFruit} />
  );
}

test("pressing the input clears it and lists every option", async () => {
  const user = userEvent.setup();
  render(<FruitPicker />);
  const input = screen.getByRole("combobox", { name: "Fruit" });

  await user.click(input);

  expect(input).toHaveProperty("value", "");
  expect(await screen.findAllByRole("option")).toHaveLength(3);
});

test("typing highlights the topmost match, so Enter selects it", async () => {
  const user = userEvent.setup();
  render(<FruitPicker />);
  const input = screen.getByRole("combobox", { name: "Fruit" });

  await user.type(input, "b{Enter}");

  expect(input).toHaveProperty("value", "Banana");
});

test("leaving without choosing restores the selected label", async () => {
  const user = userEvent.setup();
  render(<FruitPicker />);
  const input = screen.getByRole("combobox", { name: "Fruit" });

  await user.type(input, "blu");
  await user.keyboard("{Escape}");
  await user.tab();

  expect(input).toHaveProperty("value", "Apple");
});
