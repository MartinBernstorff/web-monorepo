import { cn, formatDkk, formatDkkSigned } from "@web-monorepo/ui-lib";

const ON_BUDGET_TOLERANCE = 0.5;

function isOnBudget(diff: number) {
  return Math.abs(diff) < ON_BUDGET_TOLERANCE;
}

export function VarianceText({
  diff,
  badness,
  compact = false,
}: {
  diff: number;
  badness: number;
  compact?: boolean;
}) {
  if (isOnBudget(diff)) {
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
