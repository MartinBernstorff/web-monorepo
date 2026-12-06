import { TanStackDevtools } from "@tanstack/react-devtools";

export function Devtools() {
  return (
    <TanStackDevtools
      config={{
        inspectHotkey: ["Alt", "Shift"],
        openHotkey: ["CtrlOrMeta", "Shift", "o"],
        position: "bottom-left",
      }}
    />
  );
}
