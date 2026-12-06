import { useSyncExternalStore } from "react";

// Touch-first devices without a hardware keyboard: phones and most tablets.
const MOBILE_QUERY = "(hover: none) and (pointer: coarse)";

// jsdom (used by every app's tests) has no matchMedia; treat it as desktop.
function mediaQuery() {
  return typeof window.matchMedia === "function" ? window.matchMedia(MOBILE_QUERY) : undefined;
}

function subscribe(onChange: () => void) {
  const query = mediaQuery();
  query?.addEventListener("change", onChange);
  return () => {
    query?.removeEventListener("change", onChange);
  };
}

function getSnapshot() {
  return mediaQuery()?.matches ?? false;
}

function getServerSnapshot() {
  return false;
}

/** Whether the user is on a touch-first device, where keyboard hints are noise. */
export function useIsMobile() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
