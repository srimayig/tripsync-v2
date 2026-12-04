import "server-only";
import type { AiErrorDetail } from "@/ai/provider";

/**
 * Structured, privacy-safe diagnostics for AI planning. One JSON line per
 * event, keyed by a correlation id (per action) and, once reserved, the
 * generation request id. Allowed fields are listed in `LogFields`: stage
 * names, timings, counts, codes and sanitized provider error details. Never
 * log prompts, model output, traveler answers, budgets, names or keys.
 */

/** What a planning run produces. */
export type PlanKind = "recommendations" | "itinerary" | "alternative";

export type PlanStage =
  | "start"
  | "authorize"
  | "provider"
  | "load_inputs"
  | "readiness"
  | "constraints"
  | "research_mode"
  | "reserve"
  | "call"
  | "pipeline"
  | "validate"
  | "save"
  | "fail"
  | "done";

export type LogFields = {
  outcome?: "ok" | "refused" | "blocked" | "needs_confirmation" | "error";
  kind?: PlanKind;
  /** Alternatives: how many were found and how many passed TripSync's checks. */
  alternatives?: number;
  compatible?: number;
  /** Alternatives: of the compatible ones, how many cost no more per person than the current plan. */
  costNeutral?: number;
  /** Alternatives: one fixed reason code per suggestion set aside (change-error or blocking-conflict codes only). */
  setAsideReasons?: string[];
  requestId?: string;
  operation?: string;
  code?: string;
  dbCode?: string;
  participants?: number;
  blockers?: string[];
  options?: number;
  recommended?: number;
  rejectedChecks?: string[];
  invalidSourceRefs?: number;
  sources?: number;
  repaired?: boolean;
  callLatencyMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
  groundedRequests?: number;
  estimatedMicros?: number;
  succeeded?: boolean;
  /** Research used for this run: "none" (ungrounded) or a grounding source. */
  mode?: "none" | "google_search" | "google_maps";
  detail?: AiErrorDetail;
};

export type PlanLogger = {
  readonly correlationId: string;
  log(stage: PlanStage, fields?: LogFields): void;
  error(stage: PlanStage, fields?: LogFields): void;
};

export function createPlanLogger(
  kind: PlanKind,
  sink: Pick<Console, "info" | "error"> = console,
): PlanLogger {
  const correlationId = crypto.randomUUID();
  const started = Date.now();
  const line = (level: "info" | "error", stage: PlanStage, fields: LogFields = {}) =>
    sink[level](
      JSON.stringify({ scope: "ai.planning", level, correlationId, kind, stage, elapsedMs: Date.now() - started, ...fields }),
    );
  return {
    correlationId,
    log: (stage, fields) => line("info", stage, fields),
    error: (stage, fields) => line("error", stage, fields),
  };
}

/** A logger that discards everything (tests, evals). */
export const silentLogger: PlanLogger = { correlationId: "silent", log: () => {}, error: () => {} };
