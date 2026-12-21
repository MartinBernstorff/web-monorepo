const percent = (heat: number) => `${Math.round(heat * 100)}%`;

export function heatFill(heat: number) {
  return heat === 0
    ? "var(--color-card)"
    : `color-mix(in oklch, var(--color-red-300) ${percent(heat)}, var(--color-amber-50))`;
}

export function heatStroke(heat: number) {
  return heat === 0
    ? "var(--color-border)"
    : `color-mix(in oklch, var(--color-red-600) ${percent(heat)}, var(--color-amber-400))`;
}

export function heatEdgeStroke(heat: number) {
  return heat === 0
    ? "var(--color-muted-foreground)"
    : `color-mix(in oklch, var(--color-red-600) ${percent(heat)}, var(--color-amber-400))`;
}
