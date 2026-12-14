import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { useState } from "react";
import type { ReactNode } from "react";

import { HotkeyButton } from "#ui/components/hotkey-button.tsx";
import type { HotkeyButtonProps } from "#ui/components/hotkey-button.tsx";
import {
  AlertDialog,
  AlertDialogPopup,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#ui/components/ui/alert-dialog.tsx";

export type DestructiveActionButtonProps = Omit<HotkeyButtonProps, "variant" | "onClick"> & {
  variant?: "destructive" | "destructive-ghost";
  confirmTitle: ReactNode;
  confirmDescription: ReactNode;
  confirmLabel: ReactNode;
  onConfirm: () => void;
};

export function DestructiveActionButton({
  confirmTitle,
  confirmDescription,
  confirmLabel,
  onConfirm,
  variant = "destructive",
  ...props
}: DestructiveActionButtonProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <HotkeyButton
        variant={variant}
        onClick={() => {
          setIsOpen(true);
        }}
        {...props}
      />
      <AlertDialog open={isOpen} onOpenChange={setIsOpen}>
        <AlertDialogPopup>
          <HotkeysProvider
            scope="destructive-action-confirmation"
            exclusive
            defaultOptions={{ hotkey: { ignoreInputs: false } }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
              <AlertDialogDescription>{confirmDescription}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <HotkeyButton
                hotkey="Escape"
                variant="outline"
                onClick={() => {
                  setIsOpen(false);
                }}
              >
                Cancel
              </HotkeyButton>
              <HotkeyButton
                hotkey="Enter"
                variant="destructive"
                onClick={() => {
                  setIsOpen(false);
                  onConfirm();
                }}
              >
                {confirmLabel}
              </HotkeyButton>
            </AlertDialogFooter>
          </HotkeysProvider>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}
