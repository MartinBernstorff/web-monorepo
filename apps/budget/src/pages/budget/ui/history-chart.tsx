import { formatDkk } from "@web-monorepo/ui-lib";
import { useState } from "react";
import type { PointerEvent } from "react";

import type { IsoDate } from "../../../entities/budget/index.ts";
import { isInRange, monthRangeBetween } from "../model/history.ts";
import type { MonthRange, monthlyHistory } from "../model/history.ts";
import type { AccountSeries } from "./account-series.ts";

const WIDTH = 900;
const HEIGHT = 180;
const PAD_LEFT = 48;
const PAD_BOTTOM = 22;
const PAD_TOP = 8;
const BAR_GAP = 6;
const HEADROOM = 1.1;
const MAX_AXIS_LABELS = 10;
const UNSELECTED_OPACITY = 0.35;

const monthFormat = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });

export function monthLabel(start: IsoDate) {
  return `${monthFormat.format(new Date(start))} ’${start.slice(2, 4)}`;
}

function niceStep(raw: number) {
  const power = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((multiple) => multiple * power).find((step) => step >= raw) ?? raw;
}

function formatShort(value: number) {
  const magnitude = Math.abs(value);
  const text =
    magnitude >= 1e6
      ? `${(magnitude / 1e6).toLocaleString("da-DK", { maximumFractionDigits: 2 })} mio.`
      : magnitude >= 1e3
        ? `${Math.round(magnitude / 1e3)}k`
        : `${Math.round(magnitude)}`;
  return `${value < 0 ? "−" : ""}${text}`;
}

type History = ReturnType<typeof monthlyHistory>;

type Reference = {
  budget: number;
  horizonAverage: number;
  horizonMonths: number;
  horizonLabel: string;
};

function stacksOf(history: History, series: readonly AccountSeries[]) {
  return history.map((month) => {
    let above = 0;
    let below = 0;
    return series.flatMap((entry) => {
      const { positive, negative } = entry.flowIn(month);
      const segments = [];
      if (positive !== 0) {
        segments.push({
          key: `${entry.key}+`,
          entry,
          amount: positive,
          from: above,
          to: above + positive,
        });
        above += positive;
      }
      if (negative !== 0) {
        segments.push({
          key: `${entry.key}-`,
          entry,
          amount: negative,
          from: below,
          to: below + negative,
        });
        below += negative;
      }
      return segments;
    });
  });
}

export function HistoryChart({
  label,
  history,
  series,
  reference,
  selection,
  onSelectionChange,
}: {
  label: string;
  history: History;
  series: readonly AccountSeries[];
  reference: Reference | undefined;
  selection: MonthRange | undefined;
  onSelectionChange: (selection: MonthRange | undefined) => void;
}) {
  const [drag, setDrag] = useState<{ anchor: number; current: number }>();
  const stacks = stacksOf(history, series);
  const ends = stacks.flatMap((stack) => stack.map((segment) => segment.to));
  const referenceValues = [reference?.budget ?? 0, reference?.horizonAverage ?? 0];
  const highest = Math.max(0, ...ends, ...referenceValues);
  const lowest = Math.min(0, ...ends, ...referenceValues);
  const span = Math.max(highest - lowest, 1);
  const top = highest + (highest > 0 || lowest === 0 ? span * (HEADROOM - 1) : 0);
  const bottom = lowest - (lowest < 0 ? span * (HEADROOM - 1) : 0);
  const y = (value: number) =>
    PAD_TOP + (HEIGHT - PAD_TOP - PAD_BOTTOM) * ((top - value) / (top - bottom));
  const band = (WIDTH - PAD_LEFT) / Math.max(history.length, 1);
  const barWidth = Math.max(4, band - BAR_GAP);
  const axisLabelEvery = 3 * Math.ceil(history.length / (3 * MAX_AXIS_LABELS));
  const step = niceStep((top - bottom) / 3);
  const firstGrid = Math.ceil(bottom / step);
  const gridValues = Array.from(
    { length: Math.floor(top / step) - firstGrid + 1 },
    (_, index) => (firstGrid + index) * step,
  );

  const highlighted = history.map((month, index) =>
    drag === undefined
      ? selection !== undefined && isInRange(month.start, selection)
      : index >= Math.min(drag.anchor, drag.current) &&
        index <= Math.max(drag.anchor, drag.current),
  );
  const highlightStart = highlighted.indexOf(true);
  const highlightEnd = highlighted.lastIndexOf(true);
  const hasHighlight = highlightStart !== -1;
  const highlightedTotal = stacks
    .filter((_, index) => highlighted[index] === true)
    .flat()
    .reduce((sum, segment) => sum + segment.amount, 0);
  const highlightAverage = highlightedTotal / (highlightEnd - highlightStart + 1);

  const monthIndexAt = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * WIDTH) / rect.width;
    return Math.min(history.length - 1, Math.max(0, Math.floor((x - PAD_LEFT) / band)));
  };

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="w-full cursor-crosshair touch-pan-y select-none"
      role="img"
      aria-label={`${label}, per month by account, last ${history.length} months. Drag across months to filter the transactions.`}
      onPointerDown={(event) => {
        if (event.button !== 0) {
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        const index = monthIndexAt(event);
        setDrag({ anchor: index, current: index });
      }}
      onPointerMove={(event) => {
        if (drag === undefined) {
          return;
        }
        const index = monthIndexAt(event);
        if (index !== drag.current) {
          setDrag({ ...drag, current: index });
        }
      }}
      onPointerUp={() => {
        if (drag === undefined) {
          return;
        }
        setDrag(undefined);
        const next = monthRangeBetween(history, drag.anchor, drag.current);
        const isSameAsSelection =
          next !== undefined &&
          selection !== undefined &&
          next.from === selection.from &&
          next.to === selection.to;
        onSelectionChange(isSameAsSelection ? undefined : next);
      }}
      onPointerCancel={() => {
        setDrag(undefined);
      }}
    >
      {hasHighlight ? (
        <rect
          x={PAD_LEFT + band * highlightStart}
          y={PAD_TOP}
          width={band * (highlightEnd - highlightStart + 1)}
          height={HEIGHT - PAD_TOP - PAD_BOTTOM}
          className="fill-foreground"
          opacity={0.06}
        />
      ) : undefined}
      {gridValues.map((value) => (
        <g key={value}>
          <line
            x1={PAD_LEFT}
            x2={WIDTH}
            y1={y(value)}
            y2={y(value)}
            className={value === 0 ? "stroke-muted-foreground" : "stroke-border"}
          />
          <text
            x={PAD_LEFT - 6}
            y={y(value) + 4}
            textAnchor="end"
            fontSize={11}
            className="fill-muted-foreground"
          >
            {formatShort(value)}
          </text>
        </g>
      ))}
      {history.map((month, index) => {
        const x = PAD_LEFT + band * index + BAR_GAP / 2;
        const isDimmed = hasHighlight && highlighted[index] !== true;
        const segments = stacks[index] ?? [];
        return (
          <g key={month.start} opacity={isDimmed ? UNSELECTED_OPACITY : 1}>
            <g opacity={month.isPartial ? 0.5 : 1}>
              {segments.map((segment) => (
                <rect
                  key={segment.key}
                  x={x}
                  y={y(Math.max(segment.from, segment.to))}
                  width={barWidth}
                  height={Math.abs(y(segment.from) - y(segment.to))}
                  className={
                    segment.amount > 0 ? segment.entry.color.fill : segment.entry.color.negativeFill
                  }
                />
              ))}
            </g>
            <rect
              x={PAD_LEFT + band * index}
              y={PAD_TOP}
              width={band}
              height={HEIGHT - PAD_TOP - PAD_BOTTOM}
              fill="transparent"
            >
              <title>
                {[
                  `${monthLabel(month.start)}: ${formatDkk(month.amount)}`,
                  ...segments.map(
                    (segment) => `${segment.entry.label}: ${formatDkk(segment.amount)}`,
                  ),
                ].join("\n")}
              </title>
            </rect>
            {index % axisLabelEvery === 0 ? (
              <text
                x={x + barWidth / 2}
                y={HEIGHT - 5}
                textAnchor="middle"
                fontSize={11}
                className="fill-muted-foreground"
              >
                {monthLabel(month.start)}
              </text>
            ) : undefined}
          </g>
        );
      })}
      {reference === undefined ? undefined : (
        <ReferenceLines
          reference={reference}
          y={y}
          band={band}
          months={history.length}
          showAverageLabel={!hasHighlight}
        />
      )}
      {hasHighlight ? (
        <RangeAverageLine
          average={highlightAverage}
          x1={PAD_LEFT + band * highlightStart}
          x2={PAD_LEFT + band * (highlightEnd + 1)}
          y={y(highlightAverage)}
        />
      ) : undefined}
    </svg>
  );
}

function ReferenceLines({
  reference,
  y,
  band,
  months,
  showAverageLabel,
}: {
  reference: Reference;
  y: (value: number) => number;
  band: number;
  months: number;
  showAverageLabel: boolean;
}) {
  const averageMonths = Math.max(1, Math.min(months, Math.ceil(reference.horizonMonths)));
  const horizonX = PAD_LEFT + band * (months - averageMonths);
  const averageY = y(reference.horizonAverage);
  return (
    <>
      <line
        x1={horizonX}
        x2={horizonX}
        y1={PAD_TOP}
        y2={HEIGHT - PAD_BOTTOM}
        className="pointer-events-none stroke-chart-2"
        strokeWidth={1}
        strokeDasharray="2 3"
      />
      <text
        x={horizonX + 4}
        y={PAD_TOP + 10}
        fontSize={11}
        className="pointer-events-none fill-muted-foreground stroke-background"
        strokeWidth={3}
        paintOrder="stroke"
      >
        {reference.horizonLabel} horizon
      </text>
      <line
        x1={PAD_LEFT}
        x2={WIDTH}
        y1={y(reference.budget)}
        y2={y(reference.budget)}
        className="pointer-events-none stroke-foreground"
        strokeWidth={1.5}
        strokeDasharray="5 4"
      />
      <line
        x1={horizonX}
        x2={WIDTH}
        y1={averageY}
        y2={averageY}
        className="pointer-events-none stroke-chart-2"
        strokeWidth={2.5}
      />
      {showAverageLabel ? (
        <text
          x={WIDTH - 4}
          y={averageY < PAD_TOP + 14 ? averageY + 14 : averageY - 5}
          textAnchor="end"
          fontSize={11}
          fontWeight={600}
          className="pointer-events-none fill-foreground stroke-background"
          strokeWidth={3}
          paintOrder="stroke"
        >
          {reference.horizonLabel} avg {formatShort(reference.horizonAverage)}
        </text>
      ) : undefined}
    </>
  );
}

function RangeAverageLine({
  average,
  x1,
  x2,
  y,
}: {
  average: number;
  x1: number;
  x2: number;
  y: number;
}) {
  const isNearTop = y < PAD_TOP + 14;
  return (
    <g className="pointer-events-none">
      <line x1={x1} x2={x2} y1={y} y2={y} className="stroke-chart-3" strokeWidth={2.5} />
      <text
        x={Math.min(x2, WIDTH) - 4}
        y={isNearTop ? y + 14 : y - 5}
        textAnchor="end"
        fontSize={11}
        fontWeight={600}
        className="fill-foreground stroke-background"
        strokeWidth={3}
        paintOrder="stroke"
      >
        avg {formatShort(average)}
      </text>
    </g>
  );
}
