import { useSyncExternalStore } from "react";

const MOBILE_QUERY = "(hover: none) and (pointer: coarse)";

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

export function useIsMobile() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
