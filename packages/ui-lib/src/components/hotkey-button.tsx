import { useFormatForAria, useFormatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import { useEffect, useRef, useState } from "react";
import type { ComponentProps } from "react";

import { Button } from "#ui/components/ui/button.tsx";
import { Kbd } from "#ui/components/ui/kbd.tsx";
import { useIsMobile } from "#ui/hooks/use-is-mobile.ts";

export function useHotkeyPress(hotkey: HotkeyChord, enabled: boolean) {
  const ref = useRef<HTMLButtonElement>(null);
  const [isPressed, setIsPressed] = useState(false);
  const isMobile = useIsMobile();
  const formatForDisplay = useFormatForDisplay();
  const formatForAria = useFormatForAria();

  const [wasEnabled, setWasEnabled] = useState(enabled);
  if (enabled !== wasEnabled) {
    setWasEnabled(enabled);
    setIsPressed(false);
  }

  useEffect(() => {
    const releasePress = () => {
      setIsPressed(false);
    };
    window.addEventListener("blur", releasePress);
    return () => {
      window.removeEventListener("blur", releasePress);
    };
  }, []);

  useHotkey(
    hotkey,
    () => {
      setIsPressed(true);
      ref.current?.click();
    },
    { enabled, requireReset: true },
  );
  useHotkey(
    hotkey,
    () => {
      setIsPressed(false);
    },
    { enabled, eventType: "keyup" },
  );

  return {
    buttonProps: {
      ref,
      "data-pressed": isPressed ? "" : undefined,
      "aria-keyshortcuts": formatForAria(hotkey),
    },
    hint: isMobile ? undefined : (
      <Kbd data-slot="hotkey-hint" aria-hidden="true">
        {formatForDisplay(hotkey)}
      </Kbd>
    ),
  };
}

export type HotkeyButtonProps = Omit<ComponentProps<typeof Button>, "ref"> & {
  hotkey: HotkeyChord;
  showHint?: boolean;
};

export function HotkeyButton({
  hotkey,
  showHint = true,
  children,
  disabled,
  ...props
}: HotkeyButtonProps) {
  const { buttonProps, hint } = useHotkeyPress(hotkey, disabled !== true);

  return (
    <Button disabled={disabled} {...buttonProps} {...props}>
      {children}
      {showHint ? hint : undefined}
    </Button>
  );
}
