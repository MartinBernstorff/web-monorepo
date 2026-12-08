const krFormat = new Intl.NumberFormat("da-DK", { maximumFractionDigits: 0 });

const DKK_INPUT_PATTERN = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/u;

export function formatDkk(value: number) {
  const rounded = Math.round(value);
  return `${rounded < 0 ? "−" : ""}kr ${krFormat.format(Math.abs(rounded))}`;
}

export function formatDkkSigned(value: number) {
  return `${Math.round(value) > 0 ? "+" : ""}${formatDkk(value)}`;
}

export function formatDkkInput(value: number) {
  const rounded = Math.round(value);
  return `${rounded < 0 ? "-" : ""}${krFormat.format(Math.abs(rounded))}`;
}

export function parseDkkInput(text: string): number | null {
  const normalized = text.replaceAll("−", "-").replaceAll(/kr\.?/giu, "").replaceAll(/\s/gu, "");
  if (!DKK_INPUT_PATTERN.test(normalized)) {
    return null;
  }
  const rounded = Math.round(Number(normalized.replaceAll(".", "").replace(",", ".")));
  return Object.is(rounded, -0) ? 0 : rounded;
}
