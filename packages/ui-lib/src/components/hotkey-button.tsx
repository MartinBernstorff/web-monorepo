import { useFormatForAria, useFormatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import { useEffect, useRef, useState } from "react";
import type { ComponentProps } from "react";

import { Button } from "#ui/components/ui/button.tsx";
import { Kbd } from "#ui/components/ui/kbd.tsx";
import { useIsMobile } from "#ui/hooks/use-is-mobile.ts";

export type HotkeyButtonProps = Omit<ComponentProps<typeof Button>, "ref"> & {
  hotkey: HotkeyChord;
};

/**
 * A button with a keyboard shortcut. The hotkey *presses* the button: keydown shows
 * the pressed state, keyup clicks it, so the user sees what the shortcut did.
 * The press is cancelled, without a click, if the window loses focus or the
 * button's `disabled` changes before keyup.
 * A Kbd hint shows the shortcut, except on touch-first (mobile) devices.
 */
export function HotkeyButton({ hotkey, children, disabled, ...props }: HotkeyButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [isPressed, setIsPressed] = useState(false);
  const isMobile = useIsMobile();
  const formatForDisplay = useFormatForDisplay();
  const formatForAria = useFormatForAria();
  const enabled = disabled !== true;

  // The keyup hotkey is off while disabled, so a press would never be released.
  const [wasEnabled, setWasEnabled] = useState(enabled);
  if (enabled !== wasEnabled) {
    setWasEnabled(enabled);
    setIsPressed(false);
  }

  // Keyup goes to another window when this one loses focus mid-press.
  useEffect(() => {
    const cancelPress = () => {
      setIsPressed(false);
    };
    window.addEventListener("blur", cancelPress);
    return () => {
      window.removeEventListener("blur", cancelPress);
    };
  }, []);

  useHotkey(
    hotkey,
    () => {
      setIsPressed(true);
    },
    { enabled, requireReset: true },
  );
  useHotkey(
    hotkey,
    () => {
      if (!isPressed) {
        return;
      }
      setIsPressed(false);
      buttonRef.current?.click();
    },
    { enabled, eventType: "keyup" },
  );

  return (
    <Button
      ref={buttonRef}
      disabled={disabled}
      data-hotkey-pressed={isPressed ? "" : undefined}
      aria-keyshortcuts={formatForAria(hotkey)}
      {...props}
    >
      {children}
      {/* aria-keyshortcuts announces the shortcut; keep the hint out of the accessible name. */}
      {isMobile ? undefined : (
        <Kbd data-slot="hotkey-hint" aria-hidden="true">
          {formatForDisplay(hotkey)}
        </Kbd>
      )}
    </Button>
  );
}
