import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { useState } from "react";
import type { ReactNode } from "react";

import { HotkeyButton } from "#ui/components/hotkey-button.tsx";
import type { HotkeyButtonProps } from "#ui/components/hotkey-button.tsx";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#ui/components/ui/alert-dialog.tsx";

export type DestructiveActionButtonProps = Omit<
  HotkeyButtonProps,
  "variant" | "onClick" | "title"
> & {
  /** Question shown in the confirmation dialog, e.g. "Delete project?". */
  confirmTitle: ReactNode;
  /** What will happen, e.g. "This permanently deletes the project and its data." */
  confirmDescription: ReactNode;
  /** Label of the button that performs the action, e.g. "Delete". */
  confirmLabel: ReactNode;
  /** Runs only after the user confirms. */
  onConfirm: () => void;
};

/**
 * A destructive action: shown in red, and runs `onConfirm` only after the user
 * confirms in a dialog. Use it for every action that deletes or cannot be undone.
 * In the dialog, Enter confirms and Escape cancels.
 */
export function DestructiveActionButton({
  confirmTitle,
  confirmDescription,
  confirmLabel,
  onConfirm,
  ...props
}: DestructiveActionButtonProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <HotkeyButton
        variant="destructive"
        onClick={() => {
          setIsOpen(true);
        }}
        {...props}
      />
      <AlertDialog open={isOpen} onOpenChange={setIsOpen}>
        <AlertDialogContent>
          {/*
            The dialog's contents mount only while it is open, so its hotkeys act only then.
            `exclusive` suspends every other hotkey meanwhile. Enter and Escape must fire even
            while a dialog button has focus, so the confirm hotkey wins over the focused button.
          */}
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
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
