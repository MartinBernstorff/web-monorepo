import { cn } from "@web-monorepo/ui-lib";
import type { ReactNode } from "react";

import type { Scenario, ScenarioColor } from "../model/scenario.ts";

const SCENARIO_COLORS = {
  orange: {
    dot: "bg-orange-500",
    tag: "bg-orange-50 text-orange-800 dark:bg-orange-950 dark:text-orange-200",
  },
  violet: {
    dot: "bg-violet-500",
    tag: "bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  },
  teal: { dot: "bg-teal-500", tag: "bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200" },
  pink: { dot: "bg-pink-500", tag: "bg-pink-50 text-pink-800 dark:bg-pink-950 dark:text-pink-200" },
  blue: { dot: "bg-blue-500", tag: "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200" },
  lime: { dot: "bg-lime-500", tag: "bg-lime-50 text-lime-800 dark:bg-lime-950 dark:text-lime-200" },
} as const satisfies Record<ScenarioColor, { dot: string; tag: string }>;

export function ScenarioDot({ color }: { color: ScenarioColor }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-1.5 shrink-0 rounded-full", SCENARIO_COLORS[color].dot)}
    />
  );
}

export function ScenarioTag({ color, children }: { color: ScenarioColor; children: ReactNode }) {
  return (
    <span
      className={cn(
        "ml-1.5 inline-flex rounded-sm px-1.5 py-px text-xs font-medium whitespace-nowrap",
        SCENARIO_COLORS[color].tag,
      )}
    >
      {children}
    </span>
  );
}

export function ScenarioChangeDots({ scenarios }: { scenarios: readonly Scenario[] }) {
  if (scenarios.length === 0) {
    return;
  }
  const label = `Changed in ${scenarios.map((scenario) => scenario.name).join(", ")}`;
  return (
    <span className="ml-1.5 inline-flex items-center gap-0.5 align-middle" title={label}>
      {scenarios.map((scenario) => (
        <ScenarioDot key={scenario.id} color={scenario.color} />
      ))}
      <span className="sr-only">{label}</span>
    </span>
  );
}
