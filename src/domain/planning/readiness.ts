/**
 * Who is in the group, as distinct numbers: expected, joined, checked in,
 * still checking in, and not yet joined. Planning can start with whoever has
 * checked in, but only the organizer can choose that, and the UI must never
 * suggest that people who haven't checked in have agreed to anything.
 */

export type GroupCounts = {
  /** Group size the organizer expects, if they gave one. */
  expected: number | null;
  /** Members who have joined the trip (including the organizer). */
  joined: number;
  /** Members whose check-in is submitted. */
  submitted: number;
};

export type Readiness = {
  expected: number | null;
  joined: number;
  submitted: number;
  /** Joined, but check-in not submitted yet (started or not). */
  incomplete: number;
  /** Expected but not joined yet. 0 when no group size was given. */
  notJoined: number;
  /** Everyone expected has joined, and everyone who joined has checked in. */
  everyoneIn: boolean;
  /** Enough check-ins to plan with at all. */
  canPlan: boolean;
  /** Planning now would leave people out, so the organizer must confirm. */
  requiresPartialConfirmation: boolean;
};

export const MIN_PLANNING_PARTICIPANTS = 1;

export function groupReadiness({ expected, joined, submitted }: GroupCounts): Readiness {
  const notJoined = expected !== null ? Math.max(0, expected - joined) : 0;
  const incomplete = Math.max(0, joined - submitted);
  const everyoneIn = joined > 0 && notJoined === 0 && incomplete === 0;
  const canPlan = submitted >= MIN_PLANNING_PARTICIPANTS;
  return {
    expected,
    joined,
    submitted,
    incomplete,
    notJoined,
    everyoneIn,
    canPlan,
    requiresPartialConfirmation: canPlan && !everyoneIn,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Plain-language description of who a plan would (and wouldn't) include. */
export function participationSummary(r: Readiness): string {
  const total = Math.max(r.expected ?? 0, r.joined);
  if (r.everyoneIn) return `All ${plural(total, "traveler", "travelers")} have checked in.`;
  const parts = [`${r.submitted} of ${total} ${total === 1 ? "traveler has" : "travelers have"} checked in.`];
  if (r.incomplete > 0) parts.push(`${plural(r.incomplete, "person has", "people have")} joined but not finished.`);
  if (r.notJoined > 0) parts.push(`${plural(r.notJoined, "person hasn’t", "people haven’t")} joined yet.`);
  return parts.join(" ");
}

/** What the organizer is agreeing to when planning with a partial group. */
export function partialPlanningNotice(r: Readiness): string {
  const left = r.incomplete + r.notJoined;
  return `Options will be based on the ${plural(r.submitted, "traveler", "travelers")} who checked in. ${
    left === 1 ? "The other person’s" : `The other ${left} people’s`
  } preferences, dates and budgets won’t be included, and options may need to change when they check in.`;
}
