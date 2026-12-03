import "server-only";
import { getAiProvider, getAiStatus } from "@/ai";
import { AI_ERROR_COPY, AiError } from "@/ai/provider";
import { isAdminConfigured } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTripForMember } from "@/server/trips";
import { getSelection } from "./queries";
import type { PlanningDeps } from "./service";
import { supabasePlanningStore } from "./store";

export { generateItinerary, generateRecommendations, type PlanResult } from "./service";

/** Seconds a planning server action may run (see the pages' maxDuration). */
export const PLANNING_DEADLINE_MS = 170_000;

/** Production wiring. Role checks use the caller's own RLS-bound client. */
export function planningDeps(): PlanningDeps {
  return {
    store: supabasePlanningStore,
    getProvider: () => {
      const ai = getAiProvider();
      if (!isAdminConfigured()) {
        // Without the trusted writer, nothing could be saved; refuse before spending.
        throw new AiError("not_configured", "SUPABASE_SECRET_KEY is not configured.");
      }
      return ai;
    },
    getRole: async (tripId, userId) => (await getTripForMember(tripId, userId))?.role ?? null,
    getSelection: async (tripId) => {
      const s = await getSelection(tripId);
      return s ? { optionId: s.optionId, option: s.option } : null;
    },
    deadlineMs: PLANNING_DEADLINE_MS,
  };
}

/** Organizer-only: choose which option to develop. Not group approval. */
export async function selectOption(optionId: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("select_trip_option", { p_option_id: optionId });
  if (error) throw new Error(`Failed to select option: ${error.message}`);
}

/** Whether paid planning can run at all, with a user-safe reason if not. No AI call. */
export function planningAvailability(): { available: true } | { available: false; message: string } {
  const status = getAiStatus();
  if (status.state === "disabled") return { available: false, message: AI_ERROR_COPY.disabled };
  if (status.state !== "ready" || !isAdminConfigured()) return { available: false, message: AI_ERROR_COPY.not_configured };
  return { available: true };
}

const FAILURE_COPY: Record<string, string> = {
  timeout: AI_ERROR_COPY.timeout,
  quota: AI_ERROR_COPY.quota,
  unavailable: AI_ERROR_COPY.unavailable,
  malformed: AI_ERROR_COPY.malformed,
  invalid_plan: "The planner’s result didn’t pass TripSync’s checks, so nothing was saved. Try again.",
  abandoned: "The last attempt didn’t finish, so nothing was saved. Try again.",
  internal: "Something went wrong while planning, so nothing was saved. Try again in a few minutes.",
};
export const failureMessage = (code: string | null) => FAILURE_COPY[code ?? "internal"] ?? FAILURE_COPY.internal;
