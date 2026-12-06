import { useFormatForAria, useFormatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import { useRef, useState } from "react";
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
 * A Kbd hint shows the shortcut, except on touch-first (mobile) devices.
 */
export function HotkeyButton({ hotkey, children, disabled, ...props }: HotkeyButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [isPressed, setIsPressed] = useState(false);
  const isMobile = useIsMobile();
  const formatForDisplay = useFormatForDisplay();
  const formatForAria = useFormatForAria();
  const enabled = disabled !== true;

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
      {isMobile ? undefined : <Kbd data-slot="hotkey-hint">{formatForDisplay(hotkey)}</Kbd>}
    </Button>
  );
}
