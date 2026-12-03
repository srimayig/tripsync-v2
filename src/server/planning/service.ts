import "server-only";
import type { AiConfig } from "@/ai/config";
import { plannedCalls, runItineraryPipeline, runRecommendationPipeline, type RecordCall } from "@/ai/pipeline";
import { estimateMicros, worstCaseMicros } from "@/ai/pricing";
import { AI_ERROR_COPY, AiError, type AiErrorCode, type AiProvider } from "@/ai/provider";
import type { AiOption } from "@/domain/planning/ai-schemas";
import { buildGroupConstraints, type Blocker } from "@/domain/planning/constraints";
import { snapshotRevision } from "@/domain/planning/freshness";
import { groupReadiness, partialPlanningNotice } from "@/domain/planning/readiness";
import { buildItineraryPayload, buildRecommendationPayload } from "./payload";
import { BeginRefused, type FailCode, type PlanningStore } from "./store";

/**
 * Orchestrates paid AI planning. Order matters; every gate runs before any
 * money is spent:
 *   1. authenticate + authorize (organizer of this trip)
 *   2. AI available (configured, kill switch off)
 *   3. group readiness (and explicit confirmation to plan with a partial group)
 *   4. deterministic hard-constraint check (blockers stop here, no AI call)
 *   5. atomic reservation in the database (limits, duplicate/concurrent guard)
 *   6. research → synthesis → deterministic validation
 *   7. atomic save, which refuses if the request is no longer current
 * Failures mark the request failed and release its reservation; calls that
 * were already made stay recorded.
 */

export type PlanResult =
  | { status: "ok"; id: string }
  | { status: "blocked"; blockers: Blocker[] }
  | { status: "needs_confirmation"; message: string }
  | { status: "error"; message: string };

export type PlanningDeps = {
  store: PlanningStore;
  getProvider: () => { provider: AiProvider; config: AiConfig };
  /** The caller's role in the trip via their own RLS-bound client, or null. */
  getRole: (tripId: string, userId: string) => Promise<"organizer" | "traveler" | null>;
  /** The organizer's selected option, read through the caller's client. */
  getSelection: (tripId: string) => Promise<{ optionId: string; option: AiOption } | null>;
  /** Overall deadline for one generation, across all calls. */
  deadlineMs?: number;
};

const THINKING_ALLOWANCE: Record<AiConfig["thinkingLevel"], number> = {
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
};

const GENERIC = "Something went wrong while planning, so nothing was saved. Try again in a few minutes.";

function provider(deps: PlanningDeps) {
  try {
    return deps.getProvider();
  } catch (error) {
    if (error instanceof AiError) return { error: AI_ERROR_COPY[error.code] };
    throw error;
  }
}

async function runGuarded(
  deps: PlanningDeps,
  requestId: string,
  work: (signal: AbortSignal) => Promise<string>,
): Promise<PlanResult> {
  const signal = AbortSignal.timeout(deps.deadlineMs ?? 170_000);
  try {
    return { status: "ok", id: await work(signal) };
  } catch (error) {
    const code: FailCode = error instanceof AiError ? FAIL_CODE[error.code] : "internal";
    if (!(error instanceof AiError)) console.error("Planning failed", error instanceof Error ? error.message : error);
    try {
      await deps.store.fail(requestId, code);
    } catch (cleanup) {
      // The request expires as abandoned after 10 minutes, keeping its reservation counted.
      console.error("Couldn't mark generation failed", cleanup instanceof Error ? cleanup.message : cleanup);
    }
    return { status: "error", message: error instanceof AiError ? AI_ERROR_COPY[error.code] : GENERIC };
  }
}

function recorder(deps: PlanningDeps, requestId: string, config: AiConfig): RecordCall {
  return (operation, usage, succeeded) =>
    deps.store.recordCall(requestId, operation, config.model, succeeded, {
      ...usage,
      estimatedMicros: estimateMicros(usage, config.prices),
    });
}

async function begin(
  deps: PlanningDeps,
  args: Parameters<PlanningStore["begin"]>[0],
): Promise<{ requestId: string } | PlanResult> {
  try {
    return { requestId: await deps.store.begin(args) };
  } catch (error) {
    if (error instanceof BeginRefused) return { status: "error", message: error.message };
    throw error;
  }
}

export async function generateRecommendations(
  deps: PlanningDeps,
  input: { userId: string; tripId: string; proceedWithPartial: boolean },
): Promise<PlanResult> {
  if ((await deps.getRole(input.tripId, input.userId)) !== "organizer") {
    return { status: "error", message: "Only the trip organizer can generate options." };
  }
  const ai = provider(deps);
  if ("error" in ai) return { status: "error", message: ai.error };

  const inputs = await deps.store.loadInputs(input.tripId);
  const readiness = groupReadiness({
    expected: inputs.trip.expectedGroupSize,
    joined: inputs.snapshot.memberCount,
    submitted: inputs.participants.length,
  });
  if (!readiness.canPlan) return { status: "error", message: "At least one completed check-in is needed to plan." };
  if (readiness.requiresPartialConfirmation && !input.proceedWithPartial) {
    return { status: "needs_confirmation", message: partialPlanningNotice(readiness) };
  }

  const constraints = buildGroupConstraints(inputs.trip, inputs.participants);
  if (constraints.blockers.length > 0) return { status: "blocked", blockers: constraints.blockers };

  const { provider: p, config } = ai;
  const started = await begin(deps, {
    tripId: input.tripId,
    userId: input.userId,
    kind: "recommendations",
    inputRevision: snapshotRevision(inputs.snapshot),
    participantCount: inputs.participants.length,
    optionId: null,
    model: config.model,
    reserveMicros: worstCaseMicros(
      plannedCalls("recommendations", THINKING_ALLOWANCE[config.thinkingLevel]),
      config.maxAttempts,
      config.prices,
    ),
    limits: config.limits,
  });
  if (!("requestId" in started)) return started;
  const { requestId } = started;

  return runGuarded(deps, requestId, async (signal) => {
    const outcome = await runRecommendationPipeline({
      provider: p,
      constraints,
      record: recorder(deps, requestId, config),
      signal,
    });
    return deps.store.saveRecommendations(requestId, buildRecommendationPayload(outcome, constraints, readiness));
  });
}

export async function generateItinerary(
  deps: PlanningDeps,
  input: { userId: string; tripId: string },
): Promise<PlanResult> {
  if ((await deps.getRole(input.tripId, input.userId)) !== "organizer") {
    return { status: "error", message: "Only the trip organizer can generate the itinerary." };
  }
  const selection = await deps.getSelection(input.tripId);
  if (!selection) return { status: "error", message: "Choose a getaway option first." };
  const ai = provider(deps);
  if ("error" in ai) return { status: "error", message: ai.error };

  const inputs = await deps.store.loadInputs(input.tripId);
  if (inputs.participants.length === 0) {
    return { status: "error", message: "At least one completed check-in is needed to plan." };
  }
  const constraints = buildGroupConstraints(inputs.trip, inputs.participants);
  if (constraints.blockers.length > 0) return { status: "blocked", blockers: constraints.blockers };

  const { provider: p, config } = ai;
  const started = await begin(deps, {
    tripId: input.tripId,
    userId: input.userId,
    kind: "itinerary",
    inputRevision: snapshotRevision(inputs.snapshot),
    participantCount: inputs.participants.length,
    optionId: selection.optionId,
    model: config.model,
    reserveMicros: worstCaseMicros(
      plannedCalls("itinerary", THINKING_ALLOWANCE[config.thinkingLevel]),
      config.maxAttempts,
      config.prices,
    ),
    limits: config.limits,
  });
  if (!("requestId" in started)) return started;
  const { requestId } = started;

  return runGuarded(deps, requestId, async (signal) => {
    const outcome = await runItineraryPipeline({
      provider: p,
      constraints,
      option: selection.option,
      record: recorder(deps, requestId, config),
      signal,
    });
    return deps.store.saveItinerary(requestId, buildItineraryPayload(outcome));
  });
}
