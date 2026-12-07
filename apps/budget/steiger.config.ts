import fsd from "@feature-sliced/steiger-plugin";
import { defineConfig } from "steiger";

export default defineConfig([
  ...fsd.configs.recommended,
  {
    files: ["./src/widgets/category-detail/**"],
    rules: { "fsd/insignificant-slice": "off" },
  },
]);
