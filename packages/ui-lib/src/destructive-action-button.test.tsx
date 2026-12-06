import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { DestructiveActionButton } from "./index.ts";

function renderDeleteButton(onConfirm: () => void) {
  render(
    <DestructiveActionButton
      hotkey="Mod+Backspace"
      confirmTitle="Delete project?"
      confirmDescription="This cannot be undone."
      confirmLabel="Delete"
      onConfirm={onConfirm}
    >
      Delete project
    </DestructiveActionButton>,
  );
}

test("is shown in the destructive (red) style", () => {
  renderDeleteButton(() => {});

  expect(screen.getByRole("button", { name: "Delete project" }).className).toContain(
    "text-destructive",
  );
});

test("runs the action only after confirmation", async () => {
  const user = userEvent.setup();
  const onConfirm = vi.fn<() => void>();
  renderDeleteButton(onConfirm);

  await user.click(screen.getByRole("button", { name: "Delete project" }));
  expect(onConfirm).not.toHaveBeenCalled();

  const dialog = await screen.findByRole("alertdialog");
  expect(dialog.textContent).toContain("Delete project?");

  await user.click(screen.getByRole("button", { name: "Delete" }));
  expect(onConfirm).toHaveBeenCalledOnce();
});

test("cancelling the confirmation does not run the action", async () => {
  const user = userEvent.setup();
  const onConfirm = vi.fn<() => void>();
  renderDeleteButton(onConfirm);

  await user.click(screen.getByRole("button", { name: "Delete project" }));
  await user.click(await screen.findByRole("button", { name: "Cancel" }));

  expect(onConfirm).not.toHaveBeenCalled();
});

test("Enter confirms while the dialog is open", async () => {
  const user = userEvent.setup();
  const onConfirm = vi.fn<() => void>();
  renderDeleteButton(onConfirm);

  await user.click(screen.getByRole("button", { name: "Delete project" }));
  await screen.findByRole("alertdialog");
  await user.keyboard("{Enter}");

  expect(onConfirm).toHaveBeenCalledOnce();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

test("Escape cancels while the dialog is open", async () => {
  const user = userEvent.setup();
  const onConfirm = vi.fn<() => void>();
  renderDeleteButton(onConfirm);

  await user.click(screen.getByRole("button", { name: "Delete project" }));
  await screen.findByRole("alertdialog");
  await user.keyboard("{Escape}");

  expect(onConfirm).not.toHaveBeenCalled();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

test("Enter does nothing while the dialog is closed", async () => {
  const user = userEvent.setup();
  const onConfirm = vi.fn<() => void>();
  renderDeleteButton(onConfirm);

  await user.keyboard("{Enter}");

  expect(onConfirm).not.toHaveBeenCalled();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});
