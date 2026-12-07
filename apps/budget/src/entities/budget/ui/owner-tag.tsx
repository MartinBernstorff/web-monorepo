import { cn } from "@web-monorepo/ui-lib";

import { OWNER_LABELS } from "../model/scope.ts";
import type { Owner } from "../model/schemas.ts";

const OWNER_TAG_COLORS = {
  martin: "bg-muted text-muted-foreground",
  vibeke: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  joint: "bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
} as const satisfies Record<Owner, string>;

export function OwnerTag({ owner }: { owner: Owner }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-px text-xs whitespace-nowrap",
        OWNER_TAG_COLORS[owner],
      )}
    >
      {OWNER_LABELS[owner]}
    </span>
  );
}
