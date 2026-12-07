import { showActionToast } from "@web-monorepo/ui-lib";

export const UNDO_HOTKEY = "Z";

export type UndoableChange = {
  message: string;
  apply: () => void;
  revert: () => void;
};

export function runUndoable({ message, apply, revert }: UndoableChange) {
  apply();
  showActionToast({
    title: message,
    action: {
      label: "Undo",
      hotkey: UNDO_HOTKEY,
      onAction: () => {
        revert();
        showActionToast({ title: "Undone" });
      },
    },
  });
}
