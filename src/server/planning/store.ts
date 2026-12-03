import "server-only";
import { z } from "zod";
import { parseSubmittedAnswers } from "@/domain/checkin/schema";
import type { PlanningParticipant, PlanningTrip } from "@/domain/planning/constraints";
import type { InputSnapshot } from "@/domain/planning/freshness";
import type { TravelerIdea } from "@/ai/prompts";
import { ideasForPlanning, PLATFORMS } from "@/domain/inspiration/links";
import { getAdminClient } from "@/lib/supabase/admin";

/**
 * Trusted persistence for AI planning, over the service_role-only database
 * functions. Callers must have authorized the user first (see service.ts).
 */

export type PlanningInputs = {
  trip: PlanningTrip & { expectedGroupSize: number | null };
  snapshot: InputSnapshot;
  participants: PlanningParticipant[];
};

export type BeginArgs = {
  tripId: string;
  userId: string;
  kind: "recommendations" | "itinerary" | "alternative";
  inputRevision: string;
  participantCount: number;
  optionId: string | null;
  model: string;
  reserveMicros: number;
  limits: {
    userDailyGenerations: number;
    tripDailyGenerations: number;
    appDailyGenerations: number;
    appDailyMicros: number;
  };
};

export type CallUsage = {
  estimatedMicros: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  toolPromptTokens: number;
  groundedRequests: number;
  latencyMs: number;
};

export type FailCode = "timeout" | "quota" | "unavailable" | "malformed" | "invalid_plan" | "internal";

export interface PlanningStore {
  loadInputs(tripId: string): Promise<PlanningInputs>;
  begin(args: BeginArgs): Promise<string>;
  recordCall(requestId: string, operation: string, model: string, succeeded: boolean, usage: CallUsage): Promise<void>;
  fail(requestId: string, code: FailCode): Promise<void>;
  saveRecommendations(requestId: string, payload: unknown): Promise<string>;
  saveItinerary(requestId: string, payload: unknown): Promise<string>;
  /** Saves AI alternatives for a proposal as suggestions; returns how many. */
  saveAlternatives(requestId: string, parentId: string, payload: unknown): Promise<number>;
  /** Inspiration ideas members chose to use in planning (optional seam). */
  loadIdeas?(tripId: string): Promise<TravelerIdea[]>;
}

/** Errors raised by ai_begin_generation that the user should hear about. */
export const BEGIN_ERRORS = {
  generation_in_progress: "Already working on this. Results will appear here when they’re ready.",
  limit_user: "You’ve reached today’s planning limit. Try again tomorrow.",
  limit_trip: "This trip has reached today’s planning limit. Try again tomorrow.",
  limit_app: "TripSync’s planner has reached its daily limit. Try again tomorrow.",
  limit_spend: "TripSync’s planner has reached its daily limit. Try again tomorrow.",
} as const;

export class BeginRefused extends Error {
  readonly code: keyof typeof BEGIN_ERRORS;
  constructor(code: keyof typeof BEGIN_ERRORS) {
    super(BEGIN_ERRORS[code]);
    this.code = code;
  }
}

const inputsSchema = z.object({
  trip: z.object({
    destination_mode: z.enum(["open", "known"]),
    destination: z.string().nullable(),
    expected_group_size: z.number().int().nullable(),
  }),
  member_count: z.number().int(),
  submitted_count: z.number().int(),
  last_submitted_at: z.string().nullable(),
  participants: z.array(
    z.object({
      answers: z.unknown(),
      budget_max_cents: z.number().int().nullable(),
      budget_is_hard: z.boolean().nullable(),
    }),
  ),
});

export function parsePlanningInputs(raw: unknown): PlanningInputs {
  const data = inputsSchema.parse(raw);
  const trip = {
    destinationMode: data.trip.destination_mode,
    destination: data.trip.destination,
    expectedGroupSize: data.trip.expected_group_size,
  };
  const participants: PlanningParticipant[] = [];
  for (const p of data.participants) {
    const answers = parseSubmittedAnswers(p.answers, { destinationMode: trip.destinationMode });
    if (!answers) continue; // An unparseable record is skipped, never guessed at.
    participants.push({
      answers,
      budget:
        p.budget_max_cents !== null ? { maxPerPersonCents: p.budget_max_cents, isHard: p.budget_is_hard === true } : null,
    });
  }
  return {
    trip,
    snapshot: {
      memberCount: data.member_count,
      submittedCount: data.submitted_count,
      // Normalize so revisions compare equal regardless of timestamp formatting.
      lastSubmittedAt: data.last_submitted_at ? new Date(data.last_submitted_at).toISOString() : null,
    },
    participants,
  };
}

/** A database failure in the planning store. `dbCode` is the Postgres/PostgREST code. */
export class StoreError extends Error {
  readonly dbCode: string | null;
  constructor(message: string, dbCode: string | null) {
    super(message);
    this.name = "StoreError";
    this.dbCode = dbCode;
  }
}

function rpcError(error: { message: string; code?: string }): never {
  const code = (Object.keys(BEGIN_ERRORS) as (keyof typeof BEGIN_ERRORS)[]).find((k) => error.message.includes(k));
  if (code) throw new BeginRefused(code);
  throw new StoreError(`Planning store error: ${error.message}`, error.code ?? null);
}

export const supabasePlanningStore: PlanningStore = {
  async loadInputs(tripId) {
    const { data, error } = await getAdminClient().rpc("get_planning_inputs", { p_trip_id: tripId });
    if (error) rpcError(error);
    return parsePlanningInputs(data);
  },

  async begin(a) {
    const { data, error } = await getAdminClient().rpc("ai_begin_generation", {
      p_trip_id: a.tripId,
      p_user_id: a.userId,
      p_kind: a.kind,
      p_input_revision: a.inputRevision,
      p_participant_count: a.participantCount,
      p_option_id: a.optionId,
      p_model: a.model,
      p_reserve_micros: a.reserveMicros,
      p_limits: {
        user_daily_generations: a.limits.userDailyGenerations,
        trip_daily_generations: a.limits.tripDailyGenerations,
        app_daily_generations: a.limits.appDailyGenerations,
        app_daily_micros: a.limits.appDailyMicros,
      },
    });
    if (error) rpcError(error);
    return z.uuid().parse(data);
  },

  async recordCall(requestId, operation, model, succeeded, u) {
    const { error } = await getAdminClient().rpc("ai_record_call", {
      p_request_id: requestId,
      p_operation: operation,
      p_model: model,
      p_succeeded: succeeded,
      p_usage: {
        estimated_micros: u.estimatedMicros,
        input_tokens: u.inputTokens,
        output_tokens: u.outputTokens,
        thinking_tokens: u.thinkingTokens,
        tool_prompt_tokens: u.toolPromptTokens,
        grounded_requests: u.groundedRequests,
        latency_ms: u.latencyMs,
      },
    });
    if (error) rpcError(error);
  },

  async fail(requestId, code) {
    const { error } = await getAdminClient().rpc("ai_fail_generation", { p_request_id: requestId, p_error_code: code });
    if (error) rpcError(error);
  },

  async saveRecommendations(requestId, payload) {
    const { data, error } = await getAdminClient().rpc("save_recommendation_set", {
      p_request_id: requestId,
      p_payload: payload,
    });
    if (error) rpcError(error);
    return z.uuid().parse(data);
  },

  async saveItinerary(requestId, payload) {
    const { data, error } = await getAdminClient().rpc("save_itinerary", { p_request_id: requestId, p_payload: payload });
    if (error) rpcError(error);
    return z.uuid().parse(data);
  },

  async saveAlternatives(requestId, parentId, payload) {
    const { data, error } = await getAdminClient().rpc("save_alternatives", {
      p_request_id: requestId,
      p_parent_id: parentId,
      p_payload: payload,
    });
    if (error) rpcError(error);
    return z.number().int().parse(data);
  },

  async loadIdeas(tripId) {
    const { data, error } = await getAdminClient()
      .from("inspiration_items")
      .select("title, note, place, platform")
      .eq("trip_id", tripId)
      .eq("use_in_planning", true)
      .order("created_at", { ascending: false })
      .limit(8);
    // Optional input: before the collaboration migration, or on error, plan without ideas.
    if (error) return [];
    const rows = z
      .array(z.object({ title: z.string().nullable(), note: z.string().nullable(), place: z.string().nullable(), platform: z.enum(PLATFORMS) }))
      .safeParse(data);
    return rows.success ? ideasForPlanning(rows.data) : [];
  },
};
