import { formatDkk } from "@web-monorepo/ui-lib";

import type { IsoDate } from "../../../entities/budget/index.ts";
import type { monthlyHistory } from "../model/history.ts";

const WIDTH = 900;
const HEIGHT = 180;
const PAD_LEFT = 48;
const PAD_BOTTOM = 22;
const PAD_TOP = 8;
const BAR_GAP = 6;
const HEADROOM = 1.1;
const AXIS_LABEL_EVERY = 3;

const monthFormat = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });

function monthLabel(start: IsoDate) {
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

export function HistoryChart({
  history,
  budget,
  horizonAverage,
  horizonMonths,
}: {
  history: ReturnType<typeof monthlyHistory>;
  budget: number;
  horizonAverage: number;
  horizonMonths: number;
}) {
  const top =
    Math.max(...history.map((month) => month.amount), budget, horizonAverage, 1) * HEADROOM;
  const y = (value: number) =>
    PAD_TOP + (HEIGHT - PAD_TOP - PAD_BOTTOM) * (1 - Math.max(value, 0) / top);
  const band = (WIDTH - PAD_LEFT) / Math.max(history.length, 1);
  const barWidth = Math.max(4, band - BAR_GAP);
  const step = niceStep(top / 3);
  const gridValues = Array.from({ length: Math.floor(top / step) + 1 }, (_, index) => index * step);
  const averageMonths = Math.max(1, Math.min(history.length, Math.ceil(horizonMonths)));

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="w-full"
      role="img"
      aria-label={`Per month, last ${history.length} months`}
    >
      {gridValues.map((value) => (
        <g key={value}>
          <line x1={PAD_LEFT} x2={WIDTH} y1={y(value)} y2={y(value)} className="stroke-border" />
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
        const barTop = y(month.amount);
        const barHeight = y(0) - barTop;
        return (
          <g key={month.start}>
            {barHeight > 0 ? (
              <rect
                x={x}
                y={barTop}
                width={barWidth}
                height={barHeight}
                rx={Math.min(4, barHeight)}
                className="fill-blue-300"
                opacity={month.isPartial ? 0.5 : 1}
              >
                <title>{`${monthLabel(month.start)}: ${formatDkk(month.amount)}`}</title>
              </rect>
            ) : undefined}
            {index % AXIS_LABEL_EVERY === 0 ? (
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
      <line
        x1={PAD_LEFT}
        x2={WIDTH}
        y1={y(budget)}
        y2={y(budget)}
        className="stroke-foreground"
        strokeWidth={1.5}
        strokeDasharray="5 4"
      />
      <line
        x1={PAD_LEFT + band * (history.length - averageMonths)}
        x2={WIDTH}
        y1={y(horizonAverage)}
        y2={y(horizonAverage)}
        className="stroke-chart-2"
        strokeWidth={2.5}
      />
    </svg>
  );
}
