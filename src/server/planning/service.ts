import "server-only";
import type { AiConfig } from "@/ai/config";
import {
  plannedCalls,
  runItineraryPipeline,
  runRecommendationPipeline,
  type ItineraryOutcome,
  type RecommendationOutcome,
  type RecordCall,
} from "@/ai/pipeline";
import { estimateMicros, worstCaseMicros } from "@/ai/pricing";
import { planningResearch } from "@/ai/research";
import { AI_ERROR_COPY, AiError, type AiErrorCode, type AiProvider } from "@/ai/provider";
import type { AiOption } from "@/domain/planning/ai-schemas";
import { buildGroupConstraints, type Blocker } from "@/domain/planning/constraints";
import { snapshotRevision } from "@/domain/planning/freshness";
import { groupReadiness, partialPlanningNotice } from "@/domain/planning/readiness";
import { createPlanLogger, type PlanKind, type PlanLogger } from "./log";
import { buildItineraryPayload, buildRecommendationPayload } from "./payload";
import { SOFT_BUDGET_STRETCH } from "@/domain/planning/costs";
import { privacyContext } from "@/domain/planning/privacy";
import type { GroupConstraints, PlanningParticipant } from "@/domain/planning/constraints";

/** Private budget figures that must never appear in stored, shared text. */
const privacyOf = (participants: PlanningParticipant[], gc: GroupConstraints) =>
  privacyContext(participants, gc.budget, SOFT_BUDGET_STRETCH);
import { BeginRefused, StoreError, type FailCode, type PlanningStore } from "./store";

/**
 * Orchestrates paid AI planning. Order matters; every gate runs before any
 * money is spent:
 *   1. authenticate + authorize (organizer of this trip)
 *   2. AI available (configured, kill switch off)
 *   3. group readiness (and explicit confirmation to plan with a partial group)
 *   4. deterministic hard-constraint check (blockers stop here, no AI call)
 *   5. atomic reservation in the database (limits, duplicate/concurrent guard)
 *   6. [research, only if configured] → synthesis → deterministic validation
 *   7. atomic save, which refuses if the request is no longer current
 * Failures mark the request failed and release its reservation; calls that
 * were already made stay recorded. Every stage is logged (see log.ts).
 */

export type PlanResult =
  | { status: "ok"; id: string }
  | { status: "blocked"; blockers: Blocker[] }
  | { status: "needs_confirmation"; message: string }
  /**
   * `recorded`: the failure is stored on a generation request, so the page
   * already shows it after a refresh; callers shouldn't show it again.
   */
  | { status: "error"; message: string; recorded: boolean };

export type PlanningDeps = {
  store: PlanningStore;
  getProvider: () => { provider: AiProvider; config: AiConfig };
  /** The caller's role in the trip via their own RLS-bound client, or null. */
  getRole: (tripId: string, userId: string) => Promise<"organizer" | "traveler" | null>;
  /** The organizer's selected option, read through the caller's client. */
  getSelection: (tripId: string) => Promise<{ optionId: string; option: AiOption } | null>;
  /** Overall deadline for one generation, across all calls. */
  deadlineMs?: number;
  /** Diagnostics sink; a fresh structured logger per call by default. */
  logger?: (kind: PlanKind) => PlanLogger;
};

export const THINKING_ALLOWANCE: Record<AiConfig["thinkingLevel"], number> = {
  MINIMAL: 1_024,
  LOW: 4_096,
  MEDIUM: 12_288,
  HIGH: 24_576,
};

const FAIL_CODE: Record<AiErrorCode, FailCode> = {
  timeout: "timeout",
  cancelled: "timeout",
  quota: "quota",
  unavailable: "unavailable",
  not_configured: "unavailable",
  disabled: "unavailable",
  blocked: "unavailable",
  malformed: "malformed",
  // The provider refused the request as invalid: our bug, not an outage.
  rejected: "internal",
};

const GENERIC = "Something went wrong while planning, so nothing was saved. Try again in a few minutes.";

export const refuse = (message: string): PlanResult => ({ status: "error", message, recorded: false });

export function provider(deps: Pick<PlanningDeps, "getProvider">, log: PlanLogger) {
  try {
    const p = deps.getProvider();
    log.log("provider", { outcome: "ok" });
    return p;
  } catch (error) {
    if (error instanceof AiError) {
      log.log("provider", { outcome: "refused", code: error.code });
      return { error: AI_ERROR_COPY[error.code] };
    }
    throw error;
  }
}

export async function runGuarded(
  deps: Pick<PlanningDeps, "store" | "deadlineMs">,
  log: PlanLogger,
  requestId: string,
  work: (signal: AbortSignal) => Promise<string>,
): Promise<PlanResult> {
  const signal = AbortSignal.timeout(deps.deadlineMs ?? 170_000);
  try {
    const id = await work(signal);
    log.log("done", { outcome: "ok", requestId });
    return { status: "ok", id };
  } catch (error) {
    const code: FailCode = error instanceof AiError ? FAIL_CODE[error.code] : "internal";
    if (error instanceof AiError) {
      log.error("pipeline", { outcome: "error", requestId, operation: error.operation ?? undefined, code: error.code, detail: error.detail });
    } else if (error instanceof StoreError) {
      log.error("save", { outcome: "error", requestId, code: "store", dbCode: error.dbCode ?? undefined });
    } else {
      log.error("pipeline", { outcome: "error", requestId, code: "internal", detail: { errorName: error instanceof Error ? error.name : typeof error } });
    }
    try {
      await deps.store.fail(requestId, code);
      log.log("fail", { requestId, code });
    } catch (cleanup) {
      // The request expires as abandoned after 10 minutes, keeping its reservation counted.
      log.error("fail", { requestId, dbCode: cleanup instanceof StoreError ? (cleanup.dbCode ?? undefined) : undefined });
    }
    return { status: "error", message: error instanceof AiError ? AI_ERROR_COPY[error.code] : GENERIC, recorded: true };
  }
}

export function recorder(deps: Pick<PlanningDeps, "store">, log: PlanLogger, requestId: string, config: AiConfig): RecordCall {
  return async (operation, usage, succeeded) => {
    const estimatedMicros = estimateMicros(usage, config.prices);
    log.log("call", {
      requestId,
      operation,
      succeeded,
      callLatencyMs: usage.latencyMs,
      inputTokens: usage.inputTokens + usage.toolPromptTokens,
      outputTokens: usage.outputTokens,
      thinkingTokens: usage.thinkingTokens,
      groundedRequests: usage.groundedRequests,
      estimatedMicros,
    });
    await deps.store.recordCall(requestId, operation, config.model, succeeded, { ...usage, estimatedMicros });
  };
}

export async function begin(
  deps: Pick<PlanningDeps, "store">,
  log: PlanLogger,
  args: Parameters<PlanningStore["begin"]>[0],
): Promise<{ requestId: string } | PlanResult> {
  try {
    const requestId = await deps.store.begin(args);
    log.log("reserve", { outcome: "ok", requestId, estimatedMicros: args.reserveMicros });
    return { requestId };
  } catch (error) {
    if (error instanceof BeginRefused) {
      log.log("reserve", { outcome: "refused", code: error.code });
      return refuse(error.message);
    }
    log.error("reserve", { outcome: "error", dbCode: error instanceof StoreError ? (error.dbCode ?? undefined) : undefined });
    throw error;
  }
}

function logValidation(log: PlanLogger, requestId: string, outcome: RecommendationOutcome) {
  log.log("validate", {
    requestId,
    options: outcome.options.length,
    recommended: outcome.options.filter((o) => o.validation.verdict === "recommended").length,
    rejectedChecks: outcome.options.flatMap((o) =>
      o.validation.checks.filter((c) => c.status === "violated").map((c) => c.id),
    ),
    invalidSourceRefs: outcome.options.reduce((n, o) => n + o.validation.integrity.invalidRefs, 0),
    sources: outcome.sources.length,
  });
}

function logItineraryValidation(log: PlanLogger, requestId: string, outcome: ItineraryOutcome) {
  log.log("validate", {
    requestId,
    outcome: outcome.validation.valid ? "ok" : "error",
    rejectedChecks: outcome.validation.checks.filter((c) => c.status === "violated").map((c) => c.id),
    invalidSourceRefs: outcome.validation.integrity.invalidRefs,
    sources: outcome.sources.length,
    repaired: outcome.repaired,
  });
}

export async function generateRecommendations(
  deps: PlanningDeps,
  input: { userId: string; tripId: string; proceedWithPartial: boolean },
): Promise<PlanResult> {
  const log = (deps.logger ?? createPlanLogger)("recommendations");
  log.log("start");
  if ((await deps.getRole(input.tripId, input.userId)) !== "organizer") {
    log.log("authorize", { outcome: "refused" });
    return refuse("Only the trip organizer can generate options.");
  }
  log.log("authorize", { outcome: "ok" });
  const ai = provider(deps, log);
  if ("error" in ai) return refuse(ai.error);

  const inputs = await deps.store.loadInputs(input.tripId);
  log.log("load_inputs", { participants: inputs.participants.length });
  const readiness = groupReadiness({
    expected: inputs.trip.expectedGroupSize,
    joined: inputs.snapshot.memberCount,
    submitted: inputs.participants.length,
  });
  if (!readiness.canPlan) {
    log.log("readiness", { outcome: "refused" });
    return refuse("At least one completed check-in is needed to plan.");
  }
  if (readiness.requiresPartialConfirmation && !input.proceedWithPartial) {
    log.log("readiness", { outcome: "needs_confirmation" });
    return { status: "needs_confirmation", message: partialPlanningNotice(readiness) };
  }
  log.log("readiness", { outcome: "ok" });

  const constraints = buildGroupConstraints(inputs.trip, inputs.participants);
  if (constraints.blockers.length > 0) {
    log.log("constraints", { outcome: "blocked", blockers: constraints.blockers.map((b) => b.id) });
    return { status: "blocked", blockers: constraints.blockers };
  }
  log.log("constraints", { outcome: "ok" });

  const { provider: p, config } = ai;
  const ideas = (await deps.store.loadIdeas?.(input.tripId)) ?? [];
  const research = planningResearch(p, config).recommendations;
  log.log("research_mode", { mode: research?.mode ?? "none" });
  const started = await begin(deps, log, {
    tripId: input.tripId,
    userId: input.userId,
    kind: "recommendations",
    inputRevision: snapshotRevision(inputs.snapshot),
    participantCount: inputs.participants.length,
    optionId: null,
    model: config.model,
    reserveMicros: worstCaseMicros(
      plannedCalls("recommendations", THINKING_ALLOWANCE[config.thinkingLevel], research !== null),
      config.maxAttempts,
      config.prices,
    ),
    limits: config.limits,
  });
  if (!("requestId" in started)) return started;
  const { requestId } = started;

  return runGuarded(deps, log, requestId, async (signal) => {
    const outcome = await runRecommendationPipeline({
      provider: p,
      research,
      constraints,
      ideas,
      record: recorder(deps, log, requestId, config),
      signal,
    });
    logValidation(log, requestId, outcome);
    const id = await deps.store.saveRecommendations(requestId, buildRecommendationPayload(outcome, constraints, readiness, privacyOf(inputs.participants, constraints)));
    log.log("save", { outcome: "ok", requestId });
    return id;
  });
}

export async function generateItinerary(
  deps: PlanningDeps,
  input: { userId: string; tripId: string },
): Promise<PlanResult> {
  const log = (deps.logger ?? createPlanLogger)("itinerary");
  log.log("start");
  if ((await deps.getRole(input.tripId, input.userId)) !== "organizer") {
    log.log("authorize", { outcome: "refused" });
    return refuse("Only the trip organizer can generate the itinerary.");
  }
  log.log("authorize", { outcome: "ok" });
  const selection = await deps.getSelection(input.tripId);
  if (!selection) return refuse("Choose a getaway option first.");
  const ai = provider(deps, log);
  if ("error" in ai) return refuse(ai.error);

  const inputs = await deps.store.loadInputs(input.tripId);
  log.log("load_inputs", { participants: inputs.participants.length });
  if (inputs.participants.length === 0) return refuse("At least one completed check-in is needed to plan.");
  const constraints = buildGroupConstraints(inputs.trip, inputs.participants);
  if (constraints.blockers.length > 0) {
    log.log("constraints", { outcome: "blocked", blockers: constraints.blockers.map((b) => b.id) });
    return { status: "blocked", blockers: constraints.blockers };
  }
  log.log("constraints", { outcome: "ok" });

  const { provider: p, config } = ai;
  const research = planningResearch(p, config).itinerary;
  log.log("research_mode", { mode: research?.mode ?? "none" });
  const started = await begin(deps, log, {
    tripId: input.tripId,
    userId: input.userId,
    kind: "itinerary",
    inputRevision: snapshotRevision(inputs.snapshot),
    participantCount: inputs.participants.length,
    optionId: selection.optionId,
    model: config.model,
    reserveMicros: worstCaseMicros(
      plannedCalls("itinerary", THINKING_ALLOWANCE[config.thinkingLevel], research !== null),
      config.maxAttempts,
      config.prices,
    ),
    limits: config.limits,
  });
  if (!("requestId" in started)) return started;
  const { requestId } = started;

  return runGuarded(deps, log, requestId, async (signal) => {
    const outcome = await runItineraryPipeline({
      provider: p,
      research,
      constraints,
      option: selection.option,
      record: recorder(deps, log, requestId, config),
      signal,
    });
    logItineraryValidation(log, requestId, outcome);
    const id = await deps.store.saveItinerary(requestId, buildItineraryPayload(outcome, privacyOf(inputs.participants, constraints)));
    log.log("save", { outcome: "ok", requestId });
    return id;
  });
}
