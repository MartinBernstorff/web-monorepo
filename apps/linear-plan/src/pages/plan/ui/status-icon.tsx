import type { StateType } from "../../../shared/api/index.ts";

const SIZE = 14;
const CENTER = SIZE / 2;
const RADIUS = 6;
const STROKE = 1.5;
const INNER_RADIUS = 3;

function Mark({ type }: { type: StateType }) {
  if (type === "completed") {
    return (
      <path
        d="M4.5 7.2 6.3 9 9.6 5.3"
        fill="none"
        stroke="white"
        strokeWidth={STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  if (type === "canceled" || type === "duplicate") {
    return (
      <path
        d="M5 5 9 9M9 5 5 9"
        fill="none"
        stroke="white"
        strokeWidth={STROKE}
        strokeLinecap="round"
      />
    );
  }
  return null;
}

export function StatusIcon({ type, color }: { type: StateType; color: string }) {
  const filled = type === "completed" || type === "canceled" || type === "duplicate";
  return (
    <svg
      aria-hidden="true"
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="shrink-0"
    >
      <circle
        cx={CENTER}
        cy={CENTER}
        r={filled ? CENTER : RADIUS}
        fill={filled ? color : "none"}
        stroke={filled ? "none" : color}
        strokeWidth={STROKE}
        strokeDasharray={type === "backlog" ? "2 1.4" : undefined}
      />
      {type === "started" ? (
        <path
          d={`M${CENTER} ${CENTER - INNER_RADIUS} A${INNER_RADIUS} ${INNER_RADIUS} 0 0 1 ${CENTER} ${CENTER + INNER_RADIUS} Z`}
          fill={color}
        />
      ) : undefined}
      {type === "triage" ? (
        <circle cx={CENTER} cy={CENTER} r={INNER_RADIUS} fill={color} />
      ) : undefined}
      <Mark type={type} />
    </svg>
  );
}
