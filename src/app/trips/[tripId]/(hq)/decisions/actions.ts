"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth";
import { applyProposal, collaborationDeps, createProposal, proposalInput, respondToPlan } from "@/server/collaboration";
import { planningDeps } from "@/server/planning";
import { generateAlternatives } from "@/server/planning/alternatives";
import { getLatestItinerary } from "@/server/planning/queries";
import { tripIdSchema } from "@/server/trips";

/**
 * Group decisions. Thin: re-validate every argument, identify the user, and
 * call either a database function that authorizes the caller itself
 * (votes, responses) or the collaboration service (proposals, applying).
 * Only requestAlternativesAction calls AI, and only on an explicit click.
 */

export type DecisionActionState = { error?: string; notice?: string; done?: boolean; id?: string };

const INVALID: DecisionActionState = { error: "That request wasn’t valid." };

const RPC_COPY: Record<string, string> = {
  not_allowed: "You can’t do that on this trip.",
  set_not_current: "These options have been replaced by newer ones. Vote on the latest options.",
  nothing_to_vote_on: "There are no recommended options to vote on.",
  decision_exists: "A vote on these options already exists.",
  decision_closed: "This vote is closed.",
  decision_stale: "These options have been replaced by newer ones, so this vote no longer counts.",
  invalid_option: "That option can’t be voted on.",
  vote_open: "Close the vote before developing an option.",
  option_not_leading: "Only a leading option from the vote can be developed.",
  option_not_recommended: "Only a recommended option can be developed.",
  option_not_shareable: "That option can’t be developed.",
  version_not_current: "The plan changed since you opened it. Review the current version.",
  proposal_stale: "The plan changed since this was proposed, so it’s closed.",
  proposal_closed: "This proposal is already closed.",
};

function rpcFailure(error: { message: string }): DecisionActionState {
  const code = Object.keys(RPC_COPY).find((k) => error.message.includes(k));
  if (!code) console.error("decision rpc failed");
  return { error: code ? RPC_COPY[code] : "Something went wrong. Try again." };
}

async function rpc(name: string, args: Record<string, unknown>) {
  const supabase = await createSupabaseServerClient();
  return supabase.rpc(name, args);
}

// --- Destination vote -------------------------------------------------------

export async function openVoteAction(tripId: string, setId: string): Promise<DecisionActionState> {
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(setId).success) return INVALID;
  await requireUser(`/trips/${tripId}/getaways`);
  const { error } = await rpc("open_destination_decision", { p_set_id: setId });
  if (error) return rpcFailure(error);
  refresh();
  return { done: true };
}

export async function castVoteAction(tripId: string, decisionId: string, optionId: string | null): Promise<DecisionActionState> {
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(decisionId).success || !z.uuid().nullable().safeParse(optionId).success) {
    return INVALID;
  }
  await requireUser(`/trips/${tripId}/getaways`);
  const { error } = await rpc("cast_destination_vote", { p_decision_id: decisionId, p_option_id: optionId });
  if (error) return rpcFailure(error);
  refresh();
  return { done: true };
}

export async function closeVoteAction(tripId: string, decisionId: string): Promise<DecisionActionState> {
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(decisionId).success) return INVALID;
  await requireUser(`/trips/${tripId}/getaways`);
  const { error } = await rpc("close_destination_decision", { p_decision_id: decisionId });
  if (error) return rpcFailure(error);
  refresh();
  return { done: true };
}

export async function developOptionAction(tripId: string, optionId: string): Promise<DecisionActionState> {
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(optionId).success) return INVALID;
  await requireUser(`/trips/${tripId}/getaways`);
  const { error } = await rpc("select_trip_option", { p_option_id: optionId });
  if (error) return rpcFailure(error);
  refresh();
  return { done: true };
}

// --- Plan approval ------------------------------------------------------------

export async function respondToPlanAction(tripId: string, itineraryId: string, response: string): Promise<DecisionActionState> {
  const parsed = z.enum(["approve", "request_changes"]).safeParse(response);
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(itineraryId).success || !parsed.success) return INVALID;
  const user = await requireUser(`/trips/${tripId}/decisions`);
  const result = await respondToPlan(collaborationDeps(), user.id, { tripId, itineraryId, response: parsed.data });
  refresh();
  if (result.status === "error") return { error: result.message };
  if (result.status === "blocked") return { error: result.assessment.blocking.map((b) => b.detail).join(" ") };
  return { done: true };
}

// --- Proposals ------------------------------------------------------------------

export async function createProposalAction(raw: unknown): Promise<DecisionActionState> {
  const parsed = proposalInput.safeParse(raw);
  if (!parsed.success) return { error: "Some details are missing or too long. Check the form and try again." };
  const user = await requireUser(`/trips/${parsed.data.tripId}/decisions`);
  const result = await createProposal(collaborationDeps(), user.id, parsed.data);
  if (result.status === "error") return { error: result.message };
  refresh();
  return { done: true, id: result.id };
}

async function tryApply(userId: string, proposalId: string): Promise<DecisionActionState> {
  const result = await applyProposal(collaborationDeps(), userId, proposalId);
  switch (result.status) {
    case "applied":
      return { done: true, notice: "Everyone approved, so the change is now part of the shared plan." };
    case "blocked":
      return { done: true, notice: "Everyone approved, but the change now conflicts with a traveler’s firm constraints, so it wasn’t applied." };
    case "waiting":
      return { done: true };
    case "error":
      return { error: result.message };
  }
}

export async function respondToProposalAction(tripId: string, proposalId: string, response: string, note: string): Promise<DecisionActionState> {
  if (
    !tripIdSchema.safeParse(tripId).success ||
    !z.uuid().safeParse(proposalId).success ||
    !z.enum(["approve", "reject", "request_changes"]).safeParse(response).success ||
    !z.string().max(300).safeParse(note).success
  ) {
    return INVALID;
  }
  const user = await requireUser(`/trips/${tripId}/decisions`);
  const { data, error } = await rpc("respond_to_proposal", { p_proposal_id: proposalId, p_response: response, p_note: note });
  if (error) return rpcFailure(error);
  const counts = z.object({ members: z.number(), approved: z.number(), status: z.string() }).safeParse(data);
  // The last approval applies the change (after re-checking it).
  const outcome = counts.success && counts.data.status === "open" && counts.data.approved >= counts.data.members
    ? await tryApply(user.id, proposalId)
    : { done: true };
  refresh();
  return outcome;
}

export async function applyProposalAction(tripId: string, proposalId: string): Promise<DecisionActionState> {
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(proposalId).success) return INVALID;
  const user = await requireUser(`/trips/${tripId}/decisions`);
  const outcome = await tryApply(user.id, proposalId);
  if (!outcome.error && !outcome.notice) outcome.notice = "Not everyone has approved this yet.";
  refresh();
  return outcome;
}

export async function withdrawProposalAction(tripId: string, proposalId: string): Promise<DecisionActionState> {
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(proposalId).success) return INVALID;
  await requireUser(`/trips/${tripId}/decisions`);
  const { error } = await rpc("withdraw_proposal", { p_proposal_id: proposalId });
  if (error) return rpcFailure(error);
  refresh();
  return { done: true };
}

export async function adoptAlternativeAction(tripId: string, proposalId: string): Promise<DecisionActionState> {
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(proposalId).success) return INVALID;
  const user = await requireUser(`/trips/${tripId}/decisions`);
  const { error } = await rpc("adopt_alternative", { p_proposal_id: proposalId });
  if (error) return rpcFailure(error);
  // On a one-person trip, adopting is everyone's approval.
  const outcome = await tryApply(user.id, proposalId);
  refresh();
  return outcome.error ? { done: true } : outcome;
}

// --- AI alternatives (paid; explicit click only) ------------------------------

export async function requestAlternativesAction(tripId: string, proposalId: string, goal: string): Promise<DecisionActionState> {
  const parsedGoal = z.enum(["compatible", "cheaper", "rebalance"]).safeParse(goal);
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(proposalId).success || !parsedGoal.success) return INVALID;
  const user = await requireUser(`/trips/${tripId}/decisions`);
  const result = await generateAlternatives(
    { ...planningDeps(), getProposal: collaborationDeps().getProposal, getLatestItinerary },
    { userId: user.id, tripId, proposalId, goal: parsedGoal.data },
  );
  if (result.status === "error") {
    refresh();
    return { error: result.message };
  }
  refresh();
  return { done: true };
}
