import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";

import { HotkeyButton } from "./index.ts";

function renderOnMac(ui: ReactNode) {
  return render(<HotkeysProvider defaultOptions={{ platform: "mac" }}>{ui}</HotkeysProvider>);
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

test("hotkey keydown shows the pressed state; keyup clicks the button", async () => {
  const user = userEvent.setup();
  const onClick = vi.fn<() => void>();
  renderOnMac(
    <HotkeyButton hotkey="Mod+S" onClick={onClick}>
      Save
    </HotkeyButton>,
  );
  const button = screen.getByRole("button", { name: /save/iu });

  await user.keyboard("{Meta>}{s>}");
  expect(Object.hasOwn(button.dataset, "hotkeyPressed")).toBe(true);
  expect(onClick).not.toHaveBeenCalled();

  await user.keyboard("{/s}{/Meta}");
  expect(Object.hasOwn(button.dataset, "hotkeyPressed")).toBe(false);
  expect(onClick).toHaveBeenCalledOnce();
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

test("shows a Kbd hint with the shortcut on desktop", () => {
  stubMobile(false);
  renderOnMac(<HotkeyButton hotkey="Mod+S">Save</HotkeyButton>);
  const button = screen.getByRole("button", { name: /save/iu });

  expect(button.querySelector("[data-slot=hotkey-hint]")?.textContent).toBe("⌘ S");
});

test("hides the Kbd hint on mobile", () => {
  stubMobile(true);
  renderOnMac(<HotkeyButton hotkey="Mod+S">Save</HotkeyButton>);
  const button = screen.getByRole("button", { name: "Save" });

  expect(button.querySelector("[data-slot=hotkey-hint]")).toBeNull();
});
