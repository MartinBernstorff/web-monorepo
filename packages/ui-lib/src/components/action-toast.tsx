import { Toast } from "@base-ui/react/toast";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import type { ReactElement, ReactNode } from "react";

import { HotkeyButton } from "#ui/components/hotkey-button.tsx";

export type ToastAction = {
  label: string;
  hotkey: HotkeyChord;
  onAction: () => void;
};

type ActionToastData = {
  action: ToastAction | null;
};

export const ACTION_TOAST_HOTKEY_SCOPE = "action-toast";

const actionToastManager = Toast.createToastManager<ActionToastData>();

export function showActionToast({
  title,
  action = null,
}: {
  title: ReactNode;
  action?: ToastAction | null;
}) {
  actionToastManager.close();
  return actionToastManager.add({ title, data: { action } });
}

function ActionToasts(): ReactElement {
  const { toasts, close } = Toast.useToastManager<ActionToastData>();

  return (
    <HotkeysProvider scope={ACTION_TOAST_HOTKEY_SCOPE}>
      <Toast.Portal>
        <Toast.Viewport className="fixed bottom-5 left-1/2 z-60 flex -translate-x-1/2 flex-col items-center gap-2">
          {toasts.map((toast) => {
            const action = toast.data?.action ?? null;
            return (
              <Toast.Root
                key={toast.id}
                toast={toast}
                swipeDirection="down"
                className="flex items-center gap-3 rounded-lg bg-primary px-3.5 py-2 text-sm text-primary-foreground shadow-lg/10 transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0"
              >
                <Toast.Content className="flex items-center gap-3">
                  <Toast.Title data-slot="toast-title" />
                  {action === null ? undefined : (
                    <HotkeyButton
                      hotkey={action.hotkey}
                      size="xs"
                      variant="secondary"
                      disabled={toast.transitionStatus === "ending"}
                      onClick={() => {
                        close(toast.id);
                        action.onAction();
                      }}
                    >
                      {action.label}
                    </HotkeyButton>
                  )}
                </Toast.Content>
              </Toast.Root>
            );
          })}
        </Toast.Viewport>
      </Toast.Portal>
    </HotkeysProvider>
  );
}

export function ActionToastProvider({
  children,
  timeout = 5000,
}: {
  children: ReactNode;
  timeout?: number;
}): ReactElement {
  return (
    <Toast.Provider toastManager={actionToastManager} timeout={timeout}>
      {children}
      <ActionToasts />
    </Toast.Provider>
  );
}
