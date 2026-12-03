/**
 * Group decision policy, shared by the destination vote and approvals.
 * The database computes the authoritative outcome when a vote closes
 * (close_destination_decision); this module mirrors it for live display and
 * owns the wording, so a majority is never called agreement and silence is
 * never counted as a yes.
 */

export type Tally = {
  /** Current trip members: everyone who may vote. */
  eligible: number;
  responded: number;
  abstained: number;
  /** User ids who have voted or abstained (never what they chose). */
  responders: string[];
  /** Votes per option id. */
  counts: Record<string, number>;
};

export type OutcomeKind = "unanimous" | "majority" | "plurality" | "tie" | "no_votes";

export type Outcome = {
  kind: OutcomeKind;
  /** Option ids with the most votes (several on a tie, none without votes). */
  leaders: string[];
  top: number;
  eligible: number;
  responded: number;
  abstained: number;
};

/** Same rule as the database: over ALL eligible members, not just those who voted. */
export function outcomeOf(t: Pick<Tally, "eligible" | "responded" | "abstained" | "counts">): Outcome {
  const entries = Object.entries(t.counts).filter(([, n]) => n > 0);
  const top = entries.reduce((m, [, n]) => Math.max(m, n), 0);
  const leaders = top > 0 ? entries.filter(([, n]) => n === top).map(([id]) => id) : [];
  const kind: OutcomeKind =
    top === 0
      ? "no_votes"
      : leaders.length > 1
        ? "tie"
        : top === t.eligible
          ? "unanimous"
          : top * 2 > t.eligible
            ? "majority"
            : "plurality";
  return { kind, leaders, top, eligible: t.eligible, responded: t.responded, abstained: t.abstained };
}

const of = (n: number, total: number) => `${n} of ${total}`;

/** Group-facing description of an outcome; `title` names the leading option. */
export function describeOutcome(o: Outcome, title: (id: string) => string, closed: boolean): string {
  const lead = o.leaders[0] ? title(o.leaders[0]) : "";
  switch (o.kind) {
    case "no_votes":
      return closed ? "Closed without any votes for an option." : "No votes for an option yet.";
    case "unanimous":
      return `Everyone chose ${lead}.`;
    case "majority":
      return `${lead} has a majority: ${of(o.top, o.eligible)} travelers. Not everyone agreed.`;
    case "plurality":
      return `${lead} has the most votes (${of(o.top, o.eligible)} travelers), but not a majority.`;
    case "tie":
      return `Tied between ${o.leaders.map(title).join(" and ")} (${o.top} each).${closed ? " The organizer chooses between them." : ""}`;
  }
}

export const DECISION_POLICY = [
  "Everyone on the trip can vote for one option or abstain, and change their vote until the organizer closes it.",
  "Votes are counted against everyone on the trip, so not voting is never a yes.",
  "When the vote closes, the organizer develops the leading option. A tie is broken by the organizer, between the tied options only.",
  "Picking a destination isn’t final approval: the plan is approved only when every traveler approves it.",
];

export const PROPOSAL_POLICY = [
  "A proposed change never edits the plan on its own.",
  "It’s applied only when every traveler on the trip approves it, and only if it still passes TripSync’s checks against everyone’s current constraints.",
  "If the plan changes first, older proposals are closed so they can’t overwrite it.",
];

export type ApprovalState = "approved" | "waiting" | "changes_requested" | "waiting_for_invites";

export type ApprovalStatus = {
  state: ApprovalState;
  approved: number;
  members: number;
  pending: number;
  changesRequested: number;
  /** Invited travelers the organizer expects who haven't joined yet. */
  notJoined: number;
};

/** Approval of the current plan: explicit, from everyone, and everyone expected has joined. */
export function approvalStatus(a: {
  members: number;
  approvals: number;
  changesRequested: number;
  expected: number | null;
}): ApprovalStatus {
  const notJoined = Math.max(0, (a.expected ?? 0) - a.members);
  const pending = Math.max(0, a.members - a.approvals - a.changesRequested);
  const state: ApprovalState =
    a.changesRequested > 0
      ? "changes_requested"
      : a.approvals < a.members
        ? "waiting"
        : notJoined > 0
          ? "waiting_for_invites"
          : "approved";
  return { state, approved: a.approvals, members: a.members, pending, changesRequested: a.changesRequested, notJoined };
}

export function describeApproval(s: ApprovalStatus): string {
  switch (s.state) {
    case "approved":
      return `Approved by all ${s.members} travelers.`;
    case "changes_requested":
      return `${of(s.approved, s.members)} approved; ${s.changesRequested} asked for changes.`;
    case "waiting":
      return `${of(s.approved, s.members)} approved. Waiting on ${s.pending}.`;
    case "waiting_for_invites":
      return `Everyone who has joined approved, but ${s.notJoined} invited ${s.notJoined === 1 ? "traveler hasn’t" : "travelers haven’t"} joined yet.`;
  }
}
