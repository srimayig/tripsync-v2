import "server-only";
import { z } from "zod";
import { CHANGE_ERROR_COPY, PROPOSAL_KINDS, changeSchema, type Change, type PlanState } from "@/domain/proposals/change";
import { assessPlan, blocks, checksForAppliedPlan, evaluateChange, type Evaluation, type PlanAssessment } from "@/domain/proposals/reconcile";
import { buildGroupConstraints, type GroupConstraints } from "@/domain/planning/constraints";
import { snapshotRevision, type InputSnapshot } from "@/domain/planning/freshness";
import type { Check } from "@/domain/planning/validate";
import type { PlanningInputs } from "@/server/planning/store";
import type { ItineraryView } from "@/server/planning/queries";
import { planOf, type ProposalView } from "./queries";
import { carryLogistics } from "@/domain/planning/logistics";

/**
 * Change proposals: create, evaluate continuously, and apply.
 *
 * Order for every write: the caller's membership is checked with their own
 * RLS-bound client; only then are the group's private constraints read with
 * the trusted role, the change evaluated deterministically, and the
 * service-only database function called. The database re-checks membership,
 * versions, approvals and input freshness inside its transaction, so no
 * client (or direct API call) can bypass approval.
 */

export type CollaborationDeps = {
  getRole: (tripId: string, userId: string) => Promise<"organizer" | "traveler" | null>;
  /** Private planning inputs (trusted role). */
  loadInputs: (tripId: string) => Promise<PlanningInputs>;
  getLatestItinerary: (tripId: string) => Promise<ItineraryView | null>;
  /** A proposal, read through the caller's own client. */
  getProposal: (proposalId: string) => Promise<(ProposalView & { tripId: string }) | null>;
  createProposal: (actor: string, payload: Record<string, unknown>) => Promise<string>;
  applyProposal: (proposalId: string, actor: string, snapshot: Record<string, unknown>, payload: Record<string, unknown>) => Promise<string>;
  /** service_role: records a plan response after the server's checks. */
  respondToPlan: (itineraryId: string, actor: string, response: "approve" | "request_changes", snapshot: Record<string, unknown>, assessment: Record<string, unknown>) => Promise<void>;
};

export const proposalInput = z.object({
  tripId: z.uuid(),
  itineraryId: z.uuid(),
  kind: z.enum(PROPOSAL_KINDS).exclude(["alternative"]),
  title: z.string().trim().min(1).max(120),
  reason: z.string().trim().max(500),
  change: changeSchema,
  clientKey: z.uuid(),
  inspirationId: z.uuid().nullable(),
});
export type ProposalInput = z.infer<typeof proposalInput>;

export type Group = { gc: GroupConstraints; snapshot: InputSnapshot; notCheckedIn: number };

/** The group's current constraints, or null if nobody has checked in. */
export function groupOf(inputs: PlanningInputs): Group | null {
  if (inputs.participants.length === 0) return null;
  return {
    gc: buildGroupConstraints(inputs.trip, inputs.participants),
    snapshot: inputs.snapshot,
    notCheckedIn: Math.max(0, inputs.snapshot.memberCount - inputs.participants.length),
  };
}

const DB_ERRORS: Record<string, string> = {
  version_not_current: "The plan changed while you were writing this. Your proposal wasn’t saved; start again from the current plan.",
  limit_proposals: "You’ve made a lot of proposals today. Try again tomorrow.",
  approvals_missing: "Not everyone has approved this yet.",
  proposal_stale: "The plan changed since this was proposed, so it can’t be applied. Propose it again against the current plan.",
  proposal_closed: "This proposal is already closed.",
  inputs_changed: "A traveler updated their check-in just now. Try again so the change is checked against the latest constraints.",
  not_allowed: "You can’t do that on this trip.",
  plan_not_approvable: "This plan breaks a firm constraint, so it can’t be approved. Propose a change first.",
};
const PLAN_CHANGED = "The plan changed since you opened it. Review the current version.";

export function dbMessage(error: unknown): string | null {
  const text = error instanceof Error ? error.message : String(error);
  const code = Object.keys(DB_ERRORS).find((k) => text.includes(k));
  return code ? DB_ERRORS[code] : null;
}

export type CreateResult =
  | { status: "ok"; id: string; evaluation: Evaluation }
  | { status: "error"; message: string };

export async function createProposal(deps: CollaborationDeps, userId: string, input: ProposalInput): Promise<CreateResult> {
  if (!(await deps.getRole(input.tripId, userId))) return { status: "error", message: DB_ERRORS.not_allowed };
  const latest = await deps.getLatestItinerary(input.tripId);
  if (!latest) return { status: "error", message: "There’s no shared itinerary to change yet." };
  if (latest.id !== input.itineraryId) return { status: "error", message: DB_ERRORS.version_not_current };

  const group = groupOf(await deps.loadInputs(input.tripId));
  if (!group) return { status: "error", message: "Changes can be checked once at least one traveler has checked in." };
  const result = evaluateChange({
    base: planOf(latest),
    change: input.change,
    author: "traveler",
    constraints: group.gc,
    notCheckedIn: group.notCheckedIn,
  });
  if (!result.ok) return { status: "error", message: CHANGE_ERROR_COPY[result.error] };

  try {
    const id = await deps.createProposal(userId, {
      itinerary_id: latest.id,
      kind: input.kind,
      title: input.title,
      reason: input.reason,
      change: input.change,
      evaluation: result.evaluation,
      input_revision: snapshotRevision(group.snapshot),
      client_key: input.clientKey,
      inspiration_id: input.inspirationId,
    });
    return { status: "ok", id, evaluation: result.evaluation };
  } catch (error) {
    if (String(error instanceof Error ? error.message : error).includes("version_not_current")) return { status: "error", message: PLAN_CHANGED };
    const message = dbMessage(error);
    if (message) return { status: "error", message };
    throw error;
  }
}

export type LiveEvaluation =
  | { state: "current"; evaluation: Evaluation }
  | { state: "stale" }
  | { state: "invalid"; message: string }
  | { state: "unavailable" };

/**
 * Re-evaluates proposals against the latest constraints (continuous
 * reconciliation). Deterministic and free: no AI. Only proposals written
 * against the current version can be evaluated; others are stale.
 */
export function evaluateLive(
  proposals: Pick<ProposalView, "id" | "itineraryId" | "change" | "origin">[],
  latest: Pick<ItineraryView, "id" | "days" | "items" | "costs"> | null,
  group: Group | null,
): Map<string, LiveEvaluation> {
  const out = new Map<string, LiveEvaluation>();
  const base = latest ? planOf(latest) : null;
  for (const p of proposals) {
    if (!latest || p.itineraryId !== latest.id) out.set(p.id, { state: "stale" });
    else if (!group || !p.change || !base) out.set(p.id, { state: "unavailable" });
    else {
      const r = evaluateChange({ base, change: p.change, author: p.origin === "ai_alternative" ? "ai" : "traveler", constraints: group.gc, notCheckedIn: group.notCheckedIn });
      out.set(p.id, r.ok ? { state: "current", evaluation: r.evaluation } : { state: "invalid", message: CHANGE_ERROR_COPY[r.error] });
    }
  }
  return out;
}

/** The new itinerary version's stored payload, computed from the base and the change. */
export function appliedVersionPayload(base: ItineraryView, plan: PlanState, evaluation: Evaluation, group: Group, proposal: { id: string; title: string }) {
  const baseChecks: Check[] = base.checks;
  return {
    input_revision: snapshotRevision(group.snapshot),
    participant_count: group.gc.participants,
    status: "valid",
    overview: {
      title: base.title,
      overview: base.overview,
      mealPlan: base.mealPlan,
      needsAddressed: base.needsAddressed,
      verificationNeeded: base.verificationNeeded,
      days: base.days,
      logistics: carryLogistics(base.logistics, base, { items: plan.items, costs: plan.costs }),
      repaired: false,
      researchMode: "none",
      lastChange: { proposalId: proposal.id, title: proposal.title },
    },
    validation: { checks: checksForAppliedPlan(baseChecks, plan, group.gc) },
    per_person_cents: evaluation.after.perPersonCents,
    cost_completeness: evaluation.after.completeness,
    budget_fit: evaluation.after.fit,
    items: plan.items.map((i) => ({
      day: i.day,
      date: i.date,
      position: i.position,
      slot: i.slot,
      kind: i.kind,
      title: i.title,
      details: i.details,
      duration_minutes: i.durationMinutes,
      optional: i.optional,
    })),
    costs: plan.costs.map((c) => ({
      category: c.category,
      label: c.label,
      allocation: c.allocation,
      amount_cents: c.amountCents,
      evidence: c.evidence,
      note: c.note ?? null,
    })),
  };
}

export type ApplyResult =
  | { status: "applied"; itineraryId: string }
  | { status: "blocked"; evaluation: Evaluation }
  | { status: "waiting" }
  | { status: "error"; message: string };

/**
 * Applies a proposal once every member approved: re-evaluates it against the
 * latest constraints (a hard conflict blocks it), then lets the database
 * write the new version atomically, refusing if anything changed meanwhile.
 */
export async function applyProposal(deps: CollaborationDeps, userId: string, proposalId: string): Promise<ApplyResult> {
  const proposal = await deps.getProposal(proposalId);
  if (!proposal || !(await deps.getRole(proposal.tripId, userId))) return { status: "error", message: DB_ERRORS.not_allowed };
  if (proposal.status === "applied" && proposal.appliedItineraryId) return { status: "applied", itineraryId: proposal.appliedItineraryId };
  if (proposal.status !== "open") return { status: "error", message: DB_ERRORS.proposal_closed };
  if (!proposal.change) return { status: "error", message: "This proposal can’t be read anymore." };

  const latest = await deps.getLatestItinerary(proposal.tripId);
  if (!latest || latest.id !== proposal.itineraryId) return { status: "error", message: DB_ERRORS.proposal_stale };
  const group = groupOf(await deps.loadInputs(proposal.tripId));
  if (!group) return { status: "error", message: "Nobody has checked in, so the change can’t be checked." };
  const result = evaluateChange({
    base: planOf(latest),
    change: proposal.change as Change,
    author: proposal.origin === "ai_alternative" ? "ai" : "traveler",
    constraints: group.gc,
    notCheckedIn: group.notCheckedIn,
  });
  if (!result.ok) return { status: "error", message: CHANGE_ERROR_COPY[result.error] };
  if (blocks(result.evaluation)) return { status: "blocked", evaluation: result.evaluation };

  try {
    const id = await deps.applyProposal(
      proposalId,
      userId,
      snapshotArg(group),
      appliedVersionPayload(latest, result.plan, result.evaluation, group, proposal),
    );
    return { status: "applied", itineraryId: id };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (text.includes("approvals_missing")) return { status: "waiting" };
    const message = dbMessage(error);
    if (message) return { status: "error", message };
    throw error;
  }
}

const snapshotArg = (g: Group) => ({
  member_count: g.snapshot.memberCount,
  submitted_count: g.snapshot.submittedCount,
  last_submitted_at: g.snapshot.lastSubmittedAt,
});

export type PlanResponseResult =
  | { status: "recorded" }
  | { status: "blocked"; assessment: PlanAssessment }
  | { status: "error"; message: string };

/**
 * Approve (or ask for changes to) the current plan. Approval is refused while
 * the plan breaks a firm constraint, re-checked here against everyone's
 * CURRENT constraints. The database then re-checks membership, version and
 * that the group's inputs are the ones checked, and records the response
 * against that revision, so it stops counting if anything changes later.
 * Members can't call the database function directly.
 */
export async function respondToPlan(
  deps: CollaborationDeps,
  userId: string,
  input: { tripId: string; itineraryId: string; response: "approve" | "request_changes" },
): Promise<PlanResponseResult> {
  if (!(await deps.getRole(input.tripId, userId))) return { status: "error", message: DB_ERRORS.not_allowed };
  const latest = await deps.getLatestItinerary(input.tripId);
  if (!latest || latest.id !== input.itineraryId) return { status: "error", message: PLAN_CHANGED };
  const group = groupOf(await deps.loadInputs(input.tripId));
  if (!group) return { status: "error", message: "Nobody has checked in, so the plan can’t be checked yet." };
  const assessment = assessPlan({ plan: planOf(latest), status: latest.status, storedChecks: latest.checks, constraints: group.gc });
  if (input.response === "approve" && !assessment.approvable) return { status: "blocked", assessment };
  try {
    await deps.respondToPlan(input.itineraryId, userId, input.response, snapshotArg(group), {
      approvable: assessment.approvable,
      fit: assessment.fit,
      completeness: assessment.completeness,
    });
    return { status: "recorded" };
  } catch (error) {
    const message = dbMessage(error);
    if (message) return { status: "error", message };
    throw error;
  }
}
