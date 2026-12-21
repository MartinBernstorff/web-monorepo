import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test } from "vitest";

import { PickerPopover } from "./index.ts";

const FRUITS = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "blueberry", label: "Blueberry" },
] as const;

type Fruit = (typeof FRUITS)[number]["value"];

function FruitPicker({ closeOnPick }: { closeOnPick: boolean }) {
  const [open, setOpen] = useState(true);
  const [picked, setPicked] = useState<Fruit[]>(["apple"]);
  return (
    <>
      <output aria-label="Picked">{picked.join(",")}</output>
      <output aria-label="Open">{String(open)}</output>
      <PickerPopover
        open={open}
        onOpenChange={setOpen}
        anchor={document.body}
        placeholder="Pick fruit…"
        options={FRUITS}
        selected={picked}
        closeOnPick={closeOnPick}
        onPick={(value) => {
          setPicked((current) =>
            current.includes(value)
              ? current.filter((fruit) => fruit !== value)
              : [...current, value],
          );
        }}
      />
    </>
  );
}

test("typing filters, and Enter picks the topmost match and closes", async () => {
  const user = userEvent.setup();
  render(<FruitPicker closeOnPick />);

  await user.type(await screen.findByPlaceholderText("Pick fruit…"), "ban{Enter}");

  expect(screen.getByLabelText("Picked").textContent).toBe("apple,banana");
  expect(screen.getByLabelText("Open").textContent).toBe("false");
});

test("picking a selected option reports it, so the caller can remove it", async () => {
  const user = userEvent.setup();
  render(<FruitPicker closeOnPick={false} />);

  await user.type(await screen.findByPlaceholderText("Pick fruit…"), "app{Enter}");

  expect(screen.getByLabelText("Picked").textContent).toBe("");
  expect(screen.getByLabelText("Open").textContent).toBe("true");
});
