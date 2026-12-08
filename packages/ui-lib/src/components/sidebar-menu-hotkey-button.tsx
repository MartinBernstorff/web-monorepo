import type { HotkeyChord } from "@tanstack/react-hotkeys";
import type { ComponentProps } from "react";

import { useHotkeyPress } from "#ui/components/hotkey-button.tsx";
import { SidebarMenuButton } from "#ui/components/ui/sidebar.tsx";

export type SidebarMenuHotkeyButtonProps = Omit<
  ComponentProps<typeof SidebarMenuButton>,
  "ref" | "render"
> & {
  hotkey: HotkeyChord;
};

export function SidebarMenuHotkeyButton({
  hotkey,
  children,
  disabled,
  ...props
}: SidebarMenuHotkeyButtonProps) {
  const { buttonProps, hint } = useHotkeyPress(hotkey, disabled !== true);

  return (
    <SidebarMenuButton disabled={disabled} {...buttonProps} {...props}>
      {children}
      {hint}
    </SidebarMenuButton>
  );
}
