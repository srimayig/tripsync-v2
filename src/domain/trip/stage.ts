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
  if (input.memberCount < 2) return "inviting";
  if (input.submittedCount < input.memberCount) return "checking_in";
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
      title: "Everyone’s in. Getaway options are next.",
      detail: "AI-generated options that fit the group arrive in the next release.",
      href: `${base}/itinerary`,
      primary: actions.length === 0,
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
