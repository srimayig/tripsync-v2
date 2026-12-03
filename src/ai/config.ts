import "server-only";
import { z } from "zod";

/**
 * Server-only AI configuration, validated once per process. The API key is
 * never logged or included in errors; validation messages name the variable,
 * not its value.
 *
 * Spending defaults are deliberately conservative for a small prototype.
 * Prices are ASSUMPTIONS used to estimate spend and size reservations; set
 * them from Google's current pricing page. They are not a billing guarantee.
 * Defaults (reviewed 2026-12-03, aistudio.google.com/docs/pricing, Gemini
 * 3.8 Flash, paid Standard tier): $0.75 in / $3.75 out per 1M tokens until
 * 2026-12-31, then $1.50 / $7.50; the higher 2027 prices are the defaults so
 * estimates never understate. Output includes thinking tokens. Search and
 * Maps grounding are billed per search query executed: $14 per 1,000 after
 * 5,000 free per month (the free allowance is ignored here).
 *
 * Grounding (Google Search / Google Maps) is OFF unless explicitly enabled:
 * its terms don't permit the shared, persistent display TripSync's group
 * plans need. See src/ai/research.ts.
 */

const bool = (fallback: boolean) =>
  z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((v) => (v === undefined ? fallback : v === "true" || v === "1"));

const int = (fallback: number, min: number, max: number) => z.coerce.number().int().min(min).max(max).default(fallback);
const usd = (fallback: number, max: number) => z.coerce.number().min(0).max(max).default(fallback);
const optional = (v: string | undefined) => (v === undefined || v.trim() === "" ? undefined : v.trim());

const schema = z.object({
  AI_PROVIDER: z.enum(["gemini"]),
  AI_API_KEY: z.string().min(20, "AI_API_KEY looks too short"),
  AI_MODEL: z.string().regex(/^[a-z0-9][a-z0-9.\-]{1,62}$/, "AI_MODEL must be a model id like gemini-3.8-flash"),
  /** Application-wide kill switch. Set AI_ENABLED=false to stop all AI calls. */
  AI_ENABLED: bool(true),
  AI_TIMEOUT_MS: int(60_000, 5_000, 120_000),
  /** Attempts per provider call, including the first (transient errors only). */
  AI_MAX_ATTEMPTS: int(2, 1, 3),
  AI_MAX_OUTPUT_TOKENS: int(8_192, 1_024, 16_384),
  AI_THINKING_LEVEL: z.enum(["MINIMAL", "LOW", "MEDIUM", "HIGH"]).default("LOW"),
  AI_LIMIT_USER_DAILY: int(4, 0, 100),
  AI_LIMIT_TRIP_DAILY: int(6, 0, 100),
  AI_LIMIT_APP_DAILY: int(25, 0, 1_000),
  AI_LIMIT_APP_DAILY_USD: usd(2, 100),
  AI_PRICE_INPUT_PER_MTOK_USD: usd(1.5, 100),
  AI_PRICE_OUTPUT_PER_MTOK_USD: usd(7.5, 200),
  /** Per grounded search query (Search and Maps are both billed per query). */
  AI_PRICE_GROUNDED_QUERY_USD: usd(0.014, 1),
  /** Queries assumed per grounded call when reserving spend (one call can run several). */
  AI_RESERVE_GROUNDED_QUERIES: int(10, 1, 50),
  /** Google Search grounding for getaway research. Off by default (see research.ts). */
  AI_GROUNDING_SEARCH: bool(false),
  /** Google Maps grounding for itinerary research. Off by default (see research.ts). */
  AI_GROUNDING_MAPS: bool(false),
});

export type AiConfig = {
  provider: "gemini";
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxAttempts: number;
  maxOutputTokens: number;
  thinkingLevel: "MINIMAL" | "LOW" | "MEDIUM" | "HIGH";
  limits: {
    userDailyGenerations: number;
    tripDailyGenerations: number;
    appDailyGenerations: number;
    appDailyMicros: number;
  };
  prices: { inputPerMTok: number; outputPerMTok: number; groundedQuery: number; reserveGroundedQueries: number };
  /** External research via Gemini grounding. Both off by default. */
  grounding: { search: boolean; maps: boolean };
};

export type AiStatus =
  | { state: "ready"; config: AiConfig }
  | { state: "disabled" | "not_configured" | "misconfigured"; reason: string };

export function readAiConfig(env: Record<string, string | undefined> = process.env): AiStatus {
  if (!optional(env.AI_PROVIDER) && !optional(env.AI_API_KEY)) {
    return { state: "not_configured", reason: "No AI provider is configured." };
  }
  const parsed = schema.safeParse(Object.fromEntries(Object.keys(schema.shape).map((k) => [k, optional(env[k])])));
  if (!parsed.success) {
    // Names only; issue messages never contain the key's value.
    const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0])))].join(", ");
    return { state: "misconfigured", reason: `AI configuration is invalid (${fields}).` };
  }
  const e = parsed.data;
  if (!e.AI_ENABLED) return { state: "disabled", reason: "AI features are turned off." };
  return {
    state: "ready",
    config: {
      provider: e.AI_PROVIDER,
      apiKey: e.AI_API_KEY,
      model: e.AI_MODEL,
      timeoutMs: e.AI_TIMEOUT_MS,
      maxAttempts: e.AI_MAX_ATTEMPTS,
      maxOutputTokens: e.AI_MAX_OUTPUT_TOKENS,
      thinkingLevel: e.AI_THINKING_LEVEL,
      limits: {
        userDailyGenerations: e.AI_LIMIT_USER_DAILY,
        tripDailyGenerations: e.AI_LIMIT_TRIP_DAILY,
        appDailyGenerations: e.AI_LIMIT_APP_DAILY,
        appDailyMicros: Math.round(e.AI_LIMIT_APP_DAILY_USD * 1_000_000),
      },
      prices: {
        inputPerMTok: e.AI_PRICE_INPUT_PER_MTOK_USD,
        outputPerMTok: e.AI_PRICE_OUTPUT_PER_MTOK_USD,
        groundedQuery: e.AI_PRICE_GROUNDED_QUERY_USD,
        reserveGroundedQueries: e.AI_RESERVE_GROUNDED_QUERIES,
      },
      grounding: { search: e.AI_GROUNDING_SEARCH, maps: e.AI_GROUNDING_MAPS },
    },
  };
}

let cached: AiStatus | null = null;
export function getAiStatus(): AiStatus {
  cached ??= readAiConfig();
  return cached;
}
