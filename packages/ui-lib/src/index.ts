export { Greeting, PersonNameSchema } from "./greeting.tsx";
export type { PersonName } from "./greeting.tsx";

// Convention-enforcing building blocks: prefer these over the raw primitives below.
export { HotkeyButton } from "./components/hotkey-button.tsx";
export type { HotkeyButtonProps } from "./components/hotkey-button.tsx";
export { DestructiveActionButton } from "./components/destructive-action-button.tsx";
export type { DestructiveActionButtonProps } from "./components/destructive-action-button.tsx";
export { useIsMobile } from "./hooks/use-is-mobile.ts";

// shadcn (Base UI) primitives.
export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./components/ui/alert-dialog.tsx";
export { Badge, badgeVariants } from "./components/ui/badge.tsx";
export { Button, buttonVariants } from "./components/ui/button.tsx";
export { Kbd, KbdGroup } from "./components/ui/kbd.tsx";

// kibo-ui components.
export { Status, StatusIndicator, StatusLabel } from "./components/kibo-ui/status/index.tsx";

export { cn } from "./lib/utils.ts";
