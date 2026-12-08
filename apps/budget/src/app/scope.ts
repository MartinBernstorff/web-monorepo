import { createContext, use } from "react";

import type { Scope } from "../entities/budget/index.ts";

export const ScopeContext = createContext<Scope>("all");

export function useScope() {
  return use(ScopeContext);
}
