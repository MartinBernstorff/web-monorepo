import { createContext, useContext } from "react";

import { IsoDateSchema } from "../model/schemas.ts";
import type { IsoDate } from "../model/schemas.ts";
import { SAMPLE_TODAY } from "./sample-data.ts";

export function toIsoDate(date: Date): IsoDate {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return IsoDateSchema.parse(`${date.getFullYear()}-${month}-${day}`);
}

const TodayContext = createContext<IsoDate>(toIsoDate(SAMPLE_TODAY));

export const TodayProvider = TodayContext.Provider;

export function useToday() {
  return useContext(TodayContext);
}
