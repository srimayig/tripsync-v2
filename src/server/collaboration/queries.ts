import "server-only";
import { cache } from "react";
import { z } from "zod";
import type { Tally } from "@/domain/decisions/voting";
import { changeSchema, type Change, type PlanState, type ProposalKind } from "@/domain/proposals/change";
import type { Evaluation } from "@/domain/proposals/reconcile";
import type { ItineraryView } from "@/server/planning/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Read models for collaborative decisions. Every query runs as the signed-in
 * member (RLS). Ballots are never read except the caller's own; tallies come
 * from destination_tally, which returns counts and who responded only.
 */

function missing(error: { code?: string } | null): boolean {
  // The collaboration migration may not be applied yet (staged rollout).
  return Boolean(error && ["42P01", "42883", "PGRST202", "PGRST205", "42703"].includes(error.code ?? ""));
}

const outcomeSchema = z.object({
  kind: z.enum(["unanimous", "majority", "plurality", "tie", "no_votes"]),
  leaders: z.array(z.string()),
  top: z.number().int(),
  eligible: z.number().int(),
  responded: z.number().int(),
  abstained: z.number().int(),
});
export type StoredOutcome = z.infer<typeof outcomeSchema>;

const tallySchema = z.object({
  eligible: z.number().int(),
  responded: z.number().int(),
  abstained: z.number().int(),
  responders: z.array(z.string()),
  counts: z.record(z.string(), z.number().int()),
});

export type DestinationVote = {
  id: string;
  setId: string;
  status: "open" | "closed" | "superseded";
  openedAt: string;
  closedAt: string | null;
  outcome: StoredOutcome | null;
  /** False when a newer set of options replaced the one being voted on. */
  isCurrent: boolean;
  tally: Tally;
  /** The caller's own ballot: an option id, null for an abstention, undefined if not voted. */
  myVote: string | null | undefined;
  /** The option the organizer developed after this vote, if any. */
  developedOptionId: string | null;
};

/**
 * The most recent vote on the trip's options, or null if none was opened.
 * "unavailable" when the collaboration migration isn't applied yet, so
 * pages can fall back to the organizer choosing directly.
 */
export const getDestinationVote = cache(async (tripId: string, latestSetId: string | null, userId: string): Promise<DestinationVote | null | "unavailable"> => {
  const supabase = await createSupabaseServerClient();
  const { data: d, error } = await supabase
    .from("destination_decisions")
    .select("id, set_id, status, opened_at, closed_at, outcome")
    .eq("trip_id", tripId)
    .order("opened_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (missing(error)) return "unavailable";
  if (error) throw new Error(`Failed to load the vote: ${error.message}`);
  if (!d) return null;
  const [{ data: t, error: te }, { data: mine }, { data: sel }] = await Promise.all([
    supabase.rpc("destination_tally", { p_decision_id: d.id }),
    supabase.from("destination_votes").select("option_id").eq("decision_id", d.id).eq("user_id", userId).maybeSingle(),
    supabase.from("trip_selections").select("option_id").eq("trip_id", tripId).eq("decision_id", d.id).maybeSingle(),
  ]);
  if (te) throw new Error(`Failed to load the tally: ${te.message}`);
  const outcome = outcomeSchema.safeParse(d.outcome);
  return {
    id: d.id,
    setId: d.set_id,
    status: d.status,
    openedAt: d.opened_at,
    closedAt: d.closed_at,
    outcome: outcome.success ? outcome.data : null,
    isCurrent: d.set_id === latestSetId,
    tally: tallySchema.parse(t),
    myVote: mine ? (mine.option_id as string | null) : undefined,
    developedOptionId: (sel?.option_id as string | undefined) ?? null,
  };
});

export type PlanApproval = {
  userId: string;
  response: "approve" | "request_changes";
  /** False once the group's members or check-ins changed after this response. */
  current: boolean;
  updatedAt: string;
};
export type PlanApprovalState = {
  members: number;
  expected: number;
  approved: number;
  /** Every member approved at the current inputs, and everyone expected has joined. */
  groupApproved: boolean;
  responses: PlanApproval[];
};

const approvalStateSchema = z.object({
  members: z.number().int(),
  expected: z.number().int(),
  approved: z.number().int(),
  group_approved: z.boolean(),
  responses: z.array(z.object({ user_id: z.string(), response: z.enum(["approve", "request_changes"]), current: z.boolean(), updated_at: z.string() })),
});

/** The current version's approval state, computed by the database. null before the migration. */
export const getPlanApprovals = cache(async (itineraryId: string): Promise<PlanApprovalState | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("plan_approval_state", { p_itinerary_id: itineraryId });
  if (missing(error)) return null;
  if (error) throw new Error(`Failed to load approvals: ${error.message}`);
  const s = approvalStateSchema.parse(data);
  return {
    members: s.members,
    expected: s.expected,
    approved: s.approved,
    groupApproved: s.group_approved,
    responses: s.responses.map((r) => ({ userId: r.user_id, response: r.response, current: r.current, updatedAt: r.updated_at })),
  };
});

export type ProposalStatus = "suggested" | "open" | "applied" | "rejected" | "withdrawn" | "superseded";
export type ProposalResponse = { userId: string; response: "approve" | "reject" | "request_changes"; note: string | null };

export type ProposalView = {
  id: string;
  itineraryId: string;
  baseVersion: number;
  proposedBy: string | null;
  origin: "member" | "ai_alternative";
  parentId: string | null;
  inspirationId: string | null;
  status: ProposalStatus;
  kind: ProposalKind;
  title: string;
  reason: string;
  change: Change | null;
  /** As evaluated when created. Open proposals are re-evaluated live. */
  storedEvaluation: Evaluation | null;
  createdAt: string;
  decidedAt: string | null;
  appliedItineraryId: string | null;
  alternatives: { requestedAt: string; found: number; goal: string | null; note: string } | null;
  responses: ProposalResponse[];
};

const alternativesMeta = z.object({
  requested_at: z.string(),
  found: z.number().int(),
  goal: z.string().nullable().catch(null),
  note: z.string().catch(""),
});

export const getProposals = cache(async (tripId: string): Promise<ProposalView[]> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("change_proposals")
    .select("id, itinerary_id, base_version, proposed_by, origin, parent_id, inspiration_id, status, kind, title, reason, change, evaluation, created_at, decided_at, applied_itinerary_id, alternatives")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: false })
    .limit(60);
  if (missing(error)) return [];
  if (error) throw new Error(`Failed to load proposals: ${error.message}`);
  const ids = (data ?? []).map((p) => p.id);
  const { data: responses } = ids.length
    ? await supabase.from("proposal_responses").select("proposal_id, user_id, response, note").in("proposal_id", ids)
    : { data: [] };
  return (data ?? []).map((p) => {
    const change = changeSchema.safeParse(p.change);
    const alt = alternativesMeta.safeParse(p.alternatives);
    return {
      id: p.id,
      itineraryId: p.itinerary_id,
      baseVersion: p.base_version,
      proposedBy: p.proposed_by,
      origin: p.origin,
      parentId: p.parent_id,
      inspirationId: p.inspiration_id,
      status: p.status,
      kind: p.kind,
      title: p.title,
      reason: p.reason,
      change: change.success ? change.data : null,
      storedEvaluation: (p.evaluation as Evaluation | null) ?? null,
      createdAt: p.created_at,
      decidedAt: p.decided_at,
      appliedItineraryId: p.applied_itinerary_id,
      alternatives: alt.success
        ? { requestedAt: alt.data.requested_at, found: alt.data.found, goal: alt.data.goal, note: alt.data.note }
        : null,
      responses: (responses ?? [])
        .filter((r) => r.proposal_id === p.id)
        .map((r) => ({ userId: r.user_id, response: r.response, note: r.note })),
    };
  });
});

export type DecisionEvent = {
  id: string;
  kind: string;
  actorId: string | null;
  subjectId: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
};

export const getDecisionHistory = cache(async (tripId: string): Promise<DecisionEvent[]> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("decision_events")
    .select("id, kind, actor_id, subject_id, detail, created_at")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: false })
    .limit(40);
  if (missing(error)) return [];
  if (error) throw new Error(`Failed to load decision history: ${error.message}`);
  return (data ?? []).map((e) => ({
    id: e.id,
    kind: e.kind,
    actorId: e.actor_id,
    subjectId: e.subject_id,
    detail: (e.detail ?? {}) as Record<string, unknown>,
    createdAt: e.created_at,
  }));
});

/** The itinerary as a plan the change engine works on. */
export function planOf(it: Pick<ItineraryView, "days" | "items" | "costs">): PlanState {
  return {
    days: it.days.map((d) => ({ day: d.day, date: d.date })),
    items: it.items.map((i) => ({
      day: i.day,
      date: i.date,
      position: i.position,
      slot: i.slot,
      kind: i.kind,
      title: i.title,
      details: i.details,
      durationMinutes: i.durationMinutes,
      optional: i.optional,
    })),
    costs: it.costs,
  };
}

/** Open proposals on a trip still waiting for this member's response (authors approve on creation). */
export async function countAwaitingMyResponse(tripId: string, userId: string): Promise<number> {
  const proposals = await getProposals(tripId);
  return proposals.filter((p) => p.status === "open" && !p.responses.some((r) => r.userId === userId)).length;
}
