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

export function VarianceBar({
  diff,
  badness,
  maxAbs,
  className,
}: {
  diff: number;
  badness: number;
  maxAbs: number;
  className?: string;
}) {
  const halfWidthPercent = Math.min(Math.abs(diff) / Math.max(maxAbs, 1), 1) * 50;
  return (
    <div
      title={isOnBudget(diff) ? "on budget" : `${formatDkkSigned(diff)} vs. budget`}
      className={cn(
        "relative h-3.5 w-20 before:absolute before:inset-y-0 before:left-1/2 before:w-px before:bg-border",
        className,
      )}
    >
      {halfWidthPercent < ON_BUDGET_TOLERANCE ? undefined : (
        <span
          className={cn(
            "absolute top-[3px] h-2",
            diff >= 0 ? "left-[calc(50%+1px)] rounded-r" : "right-[calc(50%+1px)] rounded-l",
            badness > 0 ? "bg-destructive" : "bg-info",
          )}
          style={{ width: `${halfWidthPercent}%` }}
        />
      )}
    </div>
  );
}
