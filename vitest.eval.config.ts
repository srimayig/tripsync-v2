import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Opt-in live AI evaluations (`pnpm ai:eval`). Separate from the default test
 * config so `pnpm test` can never make paid calls. Loads .env.local (Node's
 * built-in loader; existing variables win); values are never printed.
 */
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "node", include: ["src/evals/**/*.eval.ts"], testTimeout: 30 * 60_000 },
});
