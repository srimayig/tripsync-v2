"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { Blocker } from "@/domain/planning/constraints";
import { requireUser } from "@/server/auth";
import { generateItinerary, generateRecommendations, planningDeps, selectOption } from "@/server/planning";
import { tripIdSchema } from "@/server/trips";

/**
 * Planning actions. Thin: re-validate arguments, identify the user, and hand
 * off to the planning service, which authorizes the organizer and enforces
 * readiness, constraints and spending limits before any AI call.
 * These only ever run when the organizer presses a button, never on render.
 */

export type PlanActionState = {
  error?: string;
  confirm?: string;
  blockers?: Blocker[];
  done?: boolean;
};

/**
 * A failure stored on a generation request is rendered by the page itself
 * (after refresh), so it isn't returned again; otherwise it would show twice.
 * Failures that happen before a request exists (limits, permissions) are
 * returned for the button to show.
 */
function failure(result: { message: string; recorded: boolean }): PlanActionState {
  if (result.recorded) {
    refresh();
    return {};
  }
  return { error: result.message };
}

export async function exploreGetawaysAction(tripId: string, proceedWithPartial: boolean): Promise<PlanActionState> {
  if (!tripIdSchema.safeParse(tripId).success || typeof proceedWithPartial !== "boolean") {
    return { error: "That request wasn’t valid." };
  }
  const user = await requireUser(`/trips/${tripId}/getaways`);
  const result = await generateRecommendations(planningDeps(), { userId: user.id, tripId, proceedWithPartial });
  switch (result.status) {
    case "ok":
      refresh();
      return { done: true };
    case "needs_confirmation":
      return { confirm: result.message };
    case "blocked":
      return { blockers: result.blockers };
    case "error":
      return failure(result);
  }
}

export async function selectOptionAction(tripId: string, optionId: string): Promise<PlanActionState> {
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(optionId).success) {
    return { error: "That request wasn’t valid." };
  }
  await requireUser(`/trips/${tripId}/getaways`);
  try {
    // The database function checks the caller is this trip's organizer.
    await selectOption(optionId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("vote_open")) return { error: "Close the group vote before developing an option." };
    if (message.includes("option_not_leading")) return { error: "Only an option with the most votes can be developed." };
    console.error("select option failed");
    return { error: "Couldn’t select that option. Only the organizer can choose, and only a recommended option." };
  }
  refresh();
  return { done: true };
}

export async function buildItineraryAction(tripId: string): Promise<PlanActionState> {
  if (!tripIdSchema.safeParse(tripId).success) return { error: "That request wasn’t valid." };
  const user = await requireUser(`/trips/${tripId}/itinerary`);
  const result = await generateItinerary(planningDeps(), { userId: user.id, tripId });
  switch (result.status) {
    case "ok":
      refresh();
      return { done: true };
    case "blocked":
      return { blockers: result.blockers };
    case "needs_confirmation":
      return { confirm: result.message };
    case "error":
      return failure(result);
  }
}
