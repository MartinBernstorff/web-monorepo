import { cn, formatDkk, formatDkkSigned } from "@web-monorepo/ui-lib";

import type { IsoDate } from "../../../entities/budget/index.ts";
import { formatDkkShort } from "../model/dashboard.ts";

type Point = { date: IsoDate; netWorth: number; isToday: boolean };

const GRID_LINES = 4;
const X_LABEL_EVERY = 3;
const MIN_RANGE = 1_000;
const MIN_RELATIVE_RANGE = 0.02;

function niceStep(raw: number) {
  const magnitude = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((step) => step >= raw) ?? 10 * magnitude;
}

function asDate(date: IsoDate) {
  return new Date(`${date}T00:00:00Z`);
}

const monthLabel = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("da-DK", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function xLabel(date: IsoDate) {
  const value = asDate(date);
  const year = value.getUTCMonth() === 11 ? ` ’${String(value.getUTCFullYear()).slice(2)}` : "";
  return `${monthLabel.format(value)}${year}`;
}

export function NetWorthChart({ points }: { points: readonly Point[] }) {
  const values = points.map((point) => point.netWorth);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, Math.abs(max) * MIN_RELATIVE_RANGE, MIN_RANGE);
  const step = niceStep(range / GRID_LINES);
  const middle = (min + max) / 2;
  const low = Math.floor((middle - range / 2) / step) * step;
  const high = Math.ceil((middle + range / 2) / step) * step;
  const yPercent = (value: number) => 100 * (1 - (value - low) / (high - low));
  const xPercent = (index: number) => (100 * (index + 0.5)) / points.length;
  const ticks = Array.from(
    { length: Math.round((high - low) / step) + 1 },
    (_, index) => low + index * step,
  );
  const path = points
    .map(
      (point, index) => `${index === 0 ? "M" : "L"}${xPercent(index)},${yPercent(point.netWorth)}`,
    )
    .join(" ");

  return (
    <figure>
      <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-2">
        <div className="relative h-48 text-right text-[11px] text-muted-foreground tabular-nums">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${yPercent(tick)}%` }}
            >
              {formatDkkShort(tick)}
            </span>
          ))}
        </div>
        <div className="relative h-48">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            aria-hidden="true"
          >
            {ticks.map((tick) => (
              <line
                key={tick}
                x1={0}
                x2={100}
                y1={yPercent(tick)}
                y2={yPercent(tick)}
                className="stroke-border"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path
              d={path}
              fill="none"
              className="stroke-primary"
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="absolute inset-0 flex">
            {points.map((point, index) => {
              const previous = points[index - 1];
              return (
                <div key={point.date} className="group relative h-full flex-1">
                  <div className="absolute inset-y-0 left-1/2 hidden w-px bg-muted-foreground/40 group-hover:block" />
                  <div
                    className="absolute left-1/2 hidden size-2.5 -translate-1/2 rounded-full border-2 border-card bg-primary group-hover:block"
                    style={{ top: `${yPercent(point.netWorth)}%` }}
                  />
                  <div
                    className={cn(
                      "absolute top-0 z-10 hidden w-44 rounded-md border bg-popover p-2 text-xs text-popover-foreground shadow-md group-hover:block",
                      index < points.length / 2
                        ? "left-[calc(50%+0.5rem)]"
                        : "right-[calc(50%+0.5rem)]",
                    )}
                  >
                    <div className="mb-1 font-semibold">
                      {point.isToday ? "Today" : fullDate.format(asDate(point.date))}
                    </div>
                    <div className="flex justify-between gap-2 tabular-nums">
                      <span>Net worth</span>
                      <span>{formatDkk(point.netWorth)}</span>
                    </div>
                    {previous === undefined ? undefined : (
                      <div className="flex justify-between gap-2 tabular-nums">
                        <span>Change</span>
                        <span>{formatDkkSigned(point.netWorth - previous.netWorth)}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div />
        <div className="flex text-[11px] text-muted-foreground">
          {points.map((point, index) => (
            <span key={point.date} className="flex-1 text-center whitespace-nowrap">
              {index % X_LABEL_EVERY === 1 ? xLabel(point.date) : ""}
            </span>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>Net worth at month end</caption>
        <tbody>
          {points.map((point) => (
            <tr key={point.date}>
              <th scope="row">{point.isToday ? "Today" : point.date}</th>
              <td>{formatDkk(point.netWorth)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
