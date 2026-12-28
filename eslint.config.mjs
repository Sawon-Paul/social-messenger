import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Photos come from storage already resized, so plain <img> is fine.
  // Logging in and out reloads the page on purpose, so nothing from the last account stays in memory.
  { rules: { "@next/next/no-img-element": "off", "@next/next/no-location-assign-relative-destination": "off" } },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "demo/**",
    "tests/**",
  ]),
]);

export default eslintConfig;
