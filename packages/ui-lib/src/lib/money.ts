const krFormat = new Intl.NumberFormat("da-DK", { maximumFractionDigits: 0 });

export function formatDkk(value: number) {
  const rounded = Math.round(value);
  return `${rounded < 0 ? "−" : ""}kr ${krFormat.format(Math.abs(rounded))}`;
}

export function formatDkkSigned(value: number) {
  return `${Math.round(value) > 0 ? "+" : ""}${formatDkk(value)}`;
}
