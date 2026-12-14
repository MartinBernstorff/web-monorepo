import { createContext } from "react";

import type { InputId } from "../../../entities/budget/index.ts";

export const OpenInputContext = createContext<((inputId: InputId) => void) | undefined>(undefined);
