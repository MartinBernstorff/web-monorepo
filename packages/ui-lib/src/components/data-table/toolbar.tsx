import { useHotkey } from "@tanstack/react-hotkeys";
import { HotkeyButton } from "#ui/components/hotkey-button.tsx";
import { Button } from "#ui/components/ui/button.tsx";
import { Input } from "#ui/components/ui/input.tsx";
import { Kbd } from "#ui/components/ui/kbd.tsx";
import { useIsMobile } from "#ui/hooks/use-is-mobile.ts";
import { X } from "lucide-react";
import { useRef, useState } from "react";
import type { ReactNode } from "react";

const SEARCH_HOTKEY = "/";
const CLEAR_FILTERS_HOTKEY = "X";

export type ActiveFilter = { id: string; label: string; onClear: () => void };

export function DataTableToolbar({
  searchLabel,
  searchPlaceholder,
  search,
  onSearchChange,
  activeFilters,
  onClearFilters,
  children,
}: {
  searchLabel: string;
  searchPlaceholder: string;
  search: string;
  onSearchChange: (search: string) => void;
  activeFilters: readonly ActiveFilter[];
  onClearFilters: () => void;
  children?: ReactNode;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  const isMobile = useIsMobile();

  useHotkey(SEARCH_HOTKEY, () => {
    searchRef.current?.focus();
  });

  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex w-72 items-center">
          <span className="sr-only">{searchLabel}</span>
          <Input
            ref={searchRef}
            type="search"
            placeholder={searchPlaceholder}
            aria-keyshortcuts={SEARCH_HOTKEY}
            value={search}
            onChange={(event) => {
              onSearchChange(event.currentTarget.value);
            }}
          />
          {isMobile ? undefined : (
            <Kbd aria-hidden="true" className="pointer-events-none absolute right-2">
              {SEARCH_HOTKEY}
            </Kbd>
          )}
        </label>
        {activeFilters.map((filter) => (
          <Button
            key={filter.id}
            size="sm"
            variant="outline"
            aria-label={`Clear filter: ${filter.label}`}
            onClick={filter.onClear}
          >
            {filter.label}
            <X aria-hidden="true" />
          </Button>
        ))}
        {activeFilters.length === 0 ? undefined : (
          <HotkeyButton
            hotkey={CLEAR_FILTERS_HOTKEY}
            size="sm"
            variant="ghost"
            onClick={onClearFilters}
          >
            Clear filters
          </HotkeyButton>
        )}
      </div>
      {children}
    </div>
  );
}

export function summarizeNames(names: readonly string[]) {
  return names.length <= 2 ? names.join(", ") : `${names[0] ?? ""} +${names.length - 1}`;
}

export function compareText(a: string, b: string) {
  return a.localeCompare(b, "da-DK");
}

export function useSearchText(urlSearch: string | undefined) {
  const [text, setText] = useState(urlSearch ?? "");
  const [syncedSearch, setSyncedSearch] = useState(urlSearch);
  if (urlSearch !== syncedSearch) {
    setSyncedSearch(urlSearch);
    setText(urlSearch ?? "");
  }
  return [text, setText] as const;
}
