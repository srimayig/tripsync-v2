import { groupReadiness } from "@/domain/planning/readiness";

/**
 * Where a trip is in its planning lifecycle, derived from facts rather than
 * stored, so it can never drift out of sync with membership and check-ins.
 */
export type TripStage = "inviting" | "checking_in" | "ready_to_plan" | "planning";

export type CheckinStatus = "not_started" | "draft" | "submitted";

export type StageInput = {
  status: "gathering" | "planning" | "booked" | "completed" | "cancelled";
  memberCount: number;
  submittedCount: number;
  expectedGroupSize: number | null;
};

export function deriveStage(input: StageInput): TripStage {
  if (input.status !== "gathering") return "planning";
  const readiness = groupReadiness({
    expected: input.expectedGroupSize,
    joined: input.memberCount,
    submitted: input.submittedCount,
  });
  // Still waiting on people to join: either nobody else yet, or fewer than expected.
  if (input.memberCount < 2 || readiness.notJoined > 0) return "inviting";
  if (readiness.incomplete > 0) return "checking_in";
  return "ready_to_plan";
}

export const STAGE_LABEL: Record<TripStage, string> = {
  inviting: "Inviting the group",
  checking_in: "Collecting check-ins",
  ready_to_plan: "Ready to plan",
  planning: "Planning",
};

export const STAGES_IN_ORDER: TripStage[] = ["inviting", "checking_in", "ready_to_plan", "planning"];

export type NextAction = {
  id: "finish_checkin" | "start_checkin" | "invite" | "nudge" | "resolve" | "plan";
  title: string;
  detail: string;
  href: string;
  primary: boolean;
};

export function nextActions(args: {
  tripId: string;
  stage: TripStage;
  isOrganizer: boolean;
  myCheckin: CheckinStatus;
  memberCount: number;
  pendingCount: number;
  expectedGroupSize: number | null;
  conflictCount: number;
}): NextAction[] {
  const base = `/trips/${args.tripId}`;
  const actions: NextAction[] = [];

  if (args.myCheckin !== "submitted") {
    actions.push({
      id: args.myCheckin === "draft" ? "finish_checkin" : "start_checkin",
      title: args.myCheckin === "draft" ? "Finish your check-in" : "Complete your check-in",
      detail: "Your answers shape every option the group sees. Budget stays private.",
      href: `${base}/check-in`,
      primary: true,
    });
  }

  const stillExpected =
    args.expectedGroupSize !== null ? Math.max(0, args.expectedGroupSize - args.memberCount) : 0;
  if (args.isOrganizer && (args.memberCount < 2 || stillExpected > 0)) {
    actions.push({
      id: "invite",
      title: stillExpected > 0 ? `Invite ${stillExpected} more` : "Invite your group",
      detail: "Share one link. Friends join and check in on their own.",
      href: `${base}/travelers`,
      primary: actions.length === 0,
    });
  }

  const othersPending = args.pendingCount - (args.myCheckin === "submitted" ? 0 : 1);
  if (othersPending > 0) {
    actions.push({
      id: "nudge",
      title: `Waiting on ${othersPending} ${othersPending === 1 ? "check-in" : "check-ins"}`,
      detail: "See who’s done and who still needs a nudge.",
      href: `${base}/travelers`,
      primary: false,
    });
  }

  if (args.conflictCount > 0) {
    actions.push({
      id: "resolve",
      title: `Review ${args.conflictCount} ${args.conflictCount === 1 ? "conflict" : "conflicts"}`,
      detail: "Non-negotiables that can’t all be met yet.",
      href: `${base}#group-sync`,
      primary: false,
    });
  }

  if (args.stage === "ready_to_plan") {
    actions.push({
      id: "plan",
      title: args.isOrganizer ? "Everyone’s in. Explore getaways." : "Everyone’s in. Getaway options are next.",
      detail: args.isOrganizer
        ? "TripSync researches options and checks each against the group’s constraints."
        : "The organizer explores options that fit the whole group.",
      href: `${base}/getaways`,
      primary: actions.length === 0,
    });
  } else if (args.stage !== "planning" && args.isOrganizer && args.myCheckin === "submitted") {
    // The organizer may plan with whoever has checked in, but only after an
    // explicit confirmation on the Getaways page; never presented as "ready".
    actions.push({
      id: "plan",
      title: "Plan with who’s checked in",
      detail: "Optional. You’ll confirm first, and options may change as others check in.",
      href: `${base}/getaways`,
      primary: false,
    });
  }

  return actions;
}

// ---------------------------------------------------------------------------
// Member onboarding: one rule for where a member lands and what they're asked
// to do next, used after joining, from My trips and across Trip HQ.
// ---------------------------------------------------------------------------

export function tripHqPath(tripId: string): string {
  return `/trips/${tripId}`;
}

export function checkinPath(tripId: string): string {
  return `/trips/${tripId}/check-in`;
}

/**
 * Where a member should land when entering a trip (e.g. right after joining):
 * their check-in until it's submitted (resuming a saved draft), then Trip HQ.
 */
export function memberLandingPath(tripId: string, myCheckin: CheckinStatus): string {
  return myCheckin === "submitted" ? tripHqPath(tripId) : checkinPath(tripId);
}

export type CheckinPrompt = { title: string; detail: string; cta: string; href: string };

/** The Trip HQ call to action for a member who hasn't submitted, or null. */
export function checkinPrompt(
  tripId: string,
  myCheckin: CheckinStatus,
  progress: { stepNumber: number; totalSteps: number } | null,
): CheckinPrompt | null {
  if (myCheckin === "submitted") return null;
  if (myCheckin === "draft") {
    return {
      title: "Finish your check-in",
      detail: progress
        ? `Your answers are saved. Pick up at step ${progress.stepNumber} of ${progress.totalSteps}.`
        : "Your answers are saved. Pick up where you left off.",
      cta: "Resume check-in",
      href: checkinPath(tripId),
    };
  }
  return {
    title: "Start your check-in",
    detail: "A few quick questions so the plan fits you. Your budget stays private.",
    cta: "Start check-in",
    href: checkinPath(tripId),
  };
}
