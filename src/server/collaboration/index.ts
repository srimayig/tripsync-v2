import "server-only";
import { getAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getLatestItinerary } from "@/server/planning/queries";
import { supabasePlanningStore } from "@/server/planning/store";
import { getTripForMember } from "@/server/trips";
import { getProposals } from "./queries";
import { groupOf, type CollaborationDeps, type Group } from "./service";

export { applyProposal, createProposal, evaluateLive, proposalInput, dbMessage, respondToPlan } from "./service";

/** Production wiring. Membership checks use the caller's own client. */
export function collaborationDeps(): CollaborationDeps {
  return {
    getRole: async (tripId, userId) => (await getTripForMember(tripId, userId))?.role ?? null,
    loadInputs: (tripId) => supabasePlanningStore.loadInputs(tripId),
    getLatestItinerary,
    getProposal: async (proposalId) => {
      const supabase = await createSupabaseServerClient();
      const { data } = await supabase.from("change_proposals").select("trip_id").eq("id", proposalId).maybeSingle();
      if (!data) return null;
      const p = (await getProposals(data.trip_id)).find((x) => x.id === proposalId);
      return p ? { ...p, tripId: data.trip_id as string } : null;
    },
    createProposal: async (actor, payload) => {
      const { data, error } = await getAdminClient().rpc("create_change_proposal", { p_actor: actor, p_payload: payload });
      if (error) throw new Error(error.message);
      return data as string;
    },
    applyProposal: async (proposalId, actor, snapshot, payload) => {
      const { data, error } = await getAdminClient().rpc("apply_change_proposal", {
        p_proposal_id: proposalId,
        p_actor: actor,
        p_snapshot: snapshot,
        p_payload: payload,
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
    respondToPlan: async (itineraryId, actor, response, snapshot, assessment) => {
      const { error } = await getAdminClient().rpc("respond_to_plan", {
        p_itinerary_id: itineraryId,
        p_actor: actor,
        p_response: response,
        p_snapshot: snapshot,
        p_assessment: assessment,
      });
      if (error) throw new Error(error.message);
    },
  };
}

/**
 * The group's current constraints for live evaluation, read with the trusted
 * role. CALLERS MUST HAVE CHECKED MEMBERSHIP. Returns null if unavailable.
 */
export async function loadGroupForMember(tripId: string): Promise<Group | null> {
  if (!isAdminConfigured()) return null;
  return groupOf(await supabasePlanningStore.loadInputs(tripId));
}
