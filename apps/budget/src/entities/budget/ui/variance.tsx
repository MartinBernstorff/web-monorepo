import { cn, formatDkk, formatDkkSigned } from "@web-monorepo/ui-lib";

import { roundVariance } from "../model/budget-math.ts";

export function VarianceText({
  actual,
  budget,
  badness,
  compact = false,
}: {
  actual: number;
  budget: number;
  badness: number;
  compact?: boolean;
}) {
  const diff = roundVariance(actual - budget, budget);
  if (diff === 0) {
    return <span className="text-xs whitespace-nowrap text-muted-foreground">on budget</span>;
  }
  return (
    <span
      className={cn(
        "text-xs whitespace-nowrap",
        badness > 0 ? "text-destructive-foreground" : "text-info-foreground",
      )}
    >
      {compact
        ? formatDkkSigned(diff)
        : `${formatDkk(Math.abs(diff))} ${diff > 0 ? "over" : "under"} budget`}
    </span>
  );
}
