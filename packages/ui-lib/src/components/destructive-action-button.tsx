import { useState } from "react";
import type { ReactNode } from "react";

import { HotkeyButton } from "#ui/components/hotkey-button.tsx";
import type { HotkeyButtonProps } from "#ui/components/hotkey-button.tsx";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#ui/components/ui/alert-dialog.tsx";
import { Button } from "#ui/components/ui/button.tsx";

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
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{confirmDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={() => {
                setIsOpen(false);
                onConfirm();
              }}
            >
              {confirmLabel}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
