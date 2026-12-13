import { expect, test } from "vitest";

import { UnitTextSchema } from "./schemas.ts";
import { formatUnit, krPerMonth, multiplyUnits, parseUnit } from "./units.ts";

const unit = (text: string) => parseUnit(UnitTextSchema.parse(text));

test.each([
  ["kr/kWh", "kr/kWh"],
  ["km/years", "km/year"],
  ["kr · trip / trip", "kr"],
  ["1/month", "1/month"],
  ["", ""],
  ["visits", "visits"],
])("%j reads as %j", (text, formatted) => {
  expect(formatUnit(unit(text))).toBe(formatted);
});

test("units cancel like algebra", () => {
  const charging = [unit("km/year"), unit("kWh/km"), unit("kr/kWh")].reduce((product, factor) =>
    multiplyUnits(product, factor),
  );
  expect(formatUnit(charging)).toBe("kr/year");
});

test.each([
  [6000, "kr/year", 500],
  [300, "kr/quarter", 100],
  [100, "kr/month", 100],
  [12, "kr/week", 52],
  [1200, "kr·month/year", undefined],
  [100, "kr", undefined],
  [100, "kWh/month", undefined],
])("%d %s is %s kr/month", (value, text, monthly) => {
  const result = krPerMonth({ value, unit: unit(text) });
  if (monthly === undefined) {
    expect(result).toBeUndefined();
  } else {
    expect(result).toBeCloseTo(monthly);
  }
});
