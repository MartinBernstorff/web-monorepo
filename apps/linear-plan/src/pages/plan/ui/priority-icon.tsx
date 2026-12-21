import { cn } from "@web-monorepo/ui-lib";

import type { Priority } from "../../../shared/api/index.ts";

const BAR_X = [1.5, 6.5, 11.5] as const;
const BARS = [
  { x: 1.5, height: 5 },
  { x: 6.5, height: 8.5 },
  { x: 11.5, height: 12 },
] as const;
const FILLED_BARS: Record<Exclude<Priority, 0 | 1>, number> = { 2: 3, 3: 2, 4: 1 };

export function PriorityIcon({
  priority,
  label,
  className,
}: {
  priority: Priority;
  label: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      role="img"
      aria-label={label}
      className={cn("size-3.5 shrink-0", className)}
    >
      <title>{label}</title>
      <PriorityGlyph priority={priority} />
    </svg>
  );
}

function PriorityGlyph({ priority }: { priority: Priority }) {
  if (priority === 1) {
    return (
      <>
        <rect x="1" y="1" width="14" height="14" rx="3" className="fill-orange-500" />
        <rect x="7" y="3.5" width="2" height="6" rx="0.5" fill="white" />
        <rect x="7" y="10.75" width="2" height="2" rx="0.5" fill="white" />
      </>
    );
  }
  if (priority === 0) {
    return BAR_X.map((x) => (
      <rect
        key={x}
        x={x}
        y="7.25"
        width="3"
        height="1.5"
        rx="0.5"
        fill="currentColor"
        opacity="0.6"
      />
    ));
  }
  const filled = FILLED_BARS[priority];
  return BARS.map(({ x, height }, index) => (
    <rect
      key={x}
      x={x}
      y={14 - height}
      width="3"
      height={height}
      rx="1"
      fill="currentColor"
      opacity={index < filled ? 1 : 0.25}
    />
  ));
}
