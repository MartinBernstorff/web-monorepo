import type { UnitText } from "./schemas.ts";

export type Unit = Readonly<Record<string, number>>;
export type Quantity = { value: number; unit: Unit };

export const DIMENSIONLESS: Unit = {};
export const KRONER = "kr";

const MONTHS_PER_TIME_UNIT: Readonly<Record<string, number>> = {
  day: 12 / 365,
  week: 12 / 52,
  month: 1,
  quarter: 3,
  year: 12,
};

function baseUnitName(word: string) {
  const singular = word.endsWith("s") ? word.slice(0, -1) : word;
  return singular in MONTHS_PER_TIME_UNIT ? singular : word;
}

export function multiplyUnits(left: Unit, right: Unit, power: 1 | -1 = 1): Unit {
  const product: Record<string, number> = { ...left };
  for (const [name, exponent] of Object.entries(right)) {
    const next = (product[name] ?? 0) + exponent * power;
    if (next === 0) {
      delete product[name];
    } else {
      product[name] = next;
    }
  }
  return product;
}

function baseUnits(part: string): Unit[] {
  return part
    .split(/[*·\s]+/u)
    .filter((word) => word !== "" && word !== "1")
    .map((word) => ({ [baseUnitName(word)]: 1 }));
}

export function parseUnit(text: UnitText): Unit {
  const [numerator = "", ...denominators] = text.split("/");
  const divided = denominators
    .flatMap((part) => baseUnits(part))
    .reduce((product, unit) => multiplyUnits(product, unit, -1), DIMENSIONLESS);
  return baseUnits(numerator).reduce((product, unit) => multiplyUnits(product, unit), divided);
}

export function sameUnit(left: Unit, right: Unit) {
  const names = Object.keys(left);
  return (
    names.length === Object.keys(right).length && names.every((name) => left[name] === right[name])
  );
}

export function formatUnit(unit: Unit) {
  const part = (names: string[]) =>
    names
      .map((name) => {
        const exponent = Math.abs(unit[name] ?? 0);
        return exponent === 1 ? name : `${name}^${exponent}`;
      })
      .join("·");
  const names = Object.keys(unit);
  const numerator = part(names.filter((name) => (unit[name] ?? 0) > 0));
  const denominator = part(names.filter((name) => (unit[name] ?? 0) < 0));
  if (denominator === "") {
    return numerator;
  }
  return `${numerator === "" ? "1" : numerator}/${denominator}`;
}

export function inMonths({ value, unit }: Quantity): Quantity {
  let converted = value;
  let convertedUnit = DIMENSIONLESS;
  for (const [name, exponent] of Object.entries(unit)) {
    const months = MONTHS_PER_TIME_UNIT[name];
    converted *= months === undefined ? 1 : months ** exponent;
    convertedUnit = multiplyUnits(convertedUnit, {
      [months === undefined ? name : "month"]: exponent,
    });
  }
  return { value: converted, unit: convertedUnit };
}

export function krPerMonth(quantity: Quantity) {
  const { value, unit } = inMonths(quantity);
  const names = Object.keys(unit);
  const isKrPerMonth = names.length === 2 && unit[KRONER] === 1 && unit["month"] === -1;
  return isKrPerMonth ? value : undefined;
}
