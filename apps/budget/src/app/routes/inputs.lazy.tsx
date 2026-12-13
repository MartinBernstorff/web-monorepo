import { createLazyRoute } from "@tanstack/react-router";

import { InputsPage } from "../../pages/inputs/index.ts";

export const Route = createLazyRoute("/inputs")({ component: InputsPage });
