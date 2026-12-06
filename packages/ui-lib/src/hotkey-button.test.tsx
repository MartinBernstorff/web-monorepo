import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";

import { HotkeyButton } from "./index.ts";

function onMac(ui: ReactNode) {
  return <HotkeysProvider defaultOptions={{ platform: "mac" }}>{ui}</HotkeysProvider>;
}

function renderOnMac(ui: ReactNode) {
  return render(onMac(ui));
}

function isPressed(button: HTMLElement) {
  return Object.hasOwn(button.dataset, "hotkeyPressed");
}

function stubMobile(isMobile: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: isMobile,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test("hotkey keydown clicks the button and shows the pressed state until keyup", async () => {
  const user = userEvent.setup();
  const onClick = vi.fn<() => void>();
  renderOnMac(
    <HotkeyButton hotkey="Mod+S" onClick={onClick}>
      Save
    </HotkeyButton>,
  );
  const button = screen.getByRole("button", { name: "Save" });

  await user.keyboard("{Meta>}{s>}");
  expect(isPressed(button)).toBe(true);
  expect(onClick).toHaveBeenCalledOnce();

  await user.keyboard("{/s}{/Meta}");
  expect(isPressed(button)).toBe(false);
  expect(onClick).toHaveBeenCalledOnce();
});

test("holding the hotkey clicks once, ignoring auto-repeat", async () => {
  const user = userEvent.setup();
  const onClick = vi.fn<() => void>();
  renderOnMac(
    <HotkeyButton hotkey="Mod+S" onClick={onClick}>
      Save
    </HotkeyButton>,
  );

  await user.keyboard("{Meta>}{s>5}");
  expect(onClick).toHaveBeenCalledOnce();

  await user.keyboard("{/s}{s}{/Meta}");
  expect(onClick).toHaveBeenCalledTimes(2);
});

test("a disabled button ignores its hotkey", async () => {
  const user = userEvent.setup();
  const onClick = vi.fn<() => void>();
  renderOnMac(
    <HotkeyButton hotkey="Mod+S" onClick={onClick} disabled>
      Save
    </HotkeyButton>,
  );

  await user.keyboard("{Meta>}s{/Meta}");
  expect(onClick).not.toHaveBeenCalled();
});

test("losing window focus mid-press releases the pressed state", async () => {
  const user = userEvent.setup();
  const onClick = vi.fn<() => void>();
  renderOnMac(
    <HotkeyButton hotkey="Mod+S" onClick={onClick}>
      Save
    </HotkeyButton>,
  );
  const button = screen.getByRole("button", { name: "Save" });

  await user.keyboard("{Meta>}{s>}");
  act(() => {
    fireEvent.blur(window);
  });
  expect(isPressed(button)).toBe(false);

  await user.keyboard("{/s}{/Meta}");
  expect(onClick).toHaveBeenCalledOnce();
});

test("disabling the button mid-press releases the pressed state, also after re-enabling", async () => {
  const user = userEvent.setup();
  const onClick = vi.fn<() => void>();
  const ui = (disabled: boolean) =>
    onMac(
      <HotkeyButton hotkey="Mod+S" onClick={onClick} disabled={disabled}>
        Save
      </HotkeyButton>,
    );
  const { rerender } = render(ui(false));
  const button = screen.getByRole("button", { name: "Save" });

  await user.keyboard("{Meta>}{s>}");
  expect(isPressed(button)).toBe(true);

  rerender(ui(true));
  expect(isPressed(button)).toBe(false);

  await user.keyboard("{/s}{/Meta}");
  rerender(ui(false));
  expect(isPressed(button)).toBe(false);
  expect(onClick).toHaveBeenCalledOnce();
});

test("shows a Kbd hint with the shortcut on desktop, outside the accessible name", () => {
  stubMobile(false);
  renderOnMac(<HotkeyButton hotkey="Mod+S">Save</HotkeyButton>);
  const button = screen.getByRole("button", { name: "Save" });

  expect(button.querySelector("[data-slot=hotkey-hint]")?.textContent).toBe("⌘ S");
  expect(button.getAttribute("aria-keyshortcuts")).toBe("Meta+S");
});

test("hides the Kbd hint on mobile", () => {
  stubMobile(true);
  renderOnMac(<HotkeyButton hotkey="Mod+S">Save</HotkeyButton>);
  const button = screen.getByRole("button", { name: "Save" });

  expect(button.querySelector("[data-slot=hotkey-hint]")).toBeNull();
});
