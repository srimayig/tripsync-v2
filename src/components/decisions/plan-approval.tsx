import { CheckCircle2 } from "lucide-react";
import { respondToPlanAction } from "@/app/trips/[tripId]/(hq)/decisions/actions";
import { BudgetFitPill } from "@/components/planning/parts";
import { Pill } from "@/components/ui/primitives";
import { approvalStatus, describeApproval } from "@/domain/decisions/voting";
import type { PlanAssessment } from "@/domain/proposals/reconcile";
import type { PlanApprovalState } from "@/server/collaboration/queries";
import type { RosterEntry } from "@/server/trips";
import { ActionButton } from "./action-button";
import { ConflictList } from "./impact";

/**
 * Final group approval of the current plan version. The database decides
 * whether it's approved: every current traveler approved since the group's
 * members and check-ins last changed, and nobody expected is still to join.
 * Agreement is shown separately from TripSync's checks: an approved plan is
 * not a verified one, and unknown costs stay unknown.
 */
export function PlanApprovalPanel({
  tripId,
  itinerary,
  state,
  roster,
  assessment,
}: {
  tripId: string;
  itinerary: { id: string; version: number; title: string };
  state: PlanApprovalState;
  roster: RosterEntry[];
  /** TripSync's deterministic re-check against current constraints, or null if unavailable. */
  assessment: PlanAssessment | null;
}) {
  const current = state.responses.filter((a) => a.current);
  const status = approvalStatus({
    members: state.members,
    approvals: state.approved,
    changesRequested: current.filter((a) => a.response === "request_changes").length,
    expected: state.expected || null,
  });
  const me = roster.find((r) => r.isMe);
  const mine = current.find((a) => a.userId === me?.userId)?.response ?? null;
  const outdated = state.responses.some((a) => !a.current);
  const approved = state.groupApproved;
  const blocked = assessment !== null && !assessment.approvable;

  return (
    <section aria-labelledby="approval-heading" className="rounded-[1.5rem] border border-line bg-white/50 p-6 shadow-soft">
      <div className="flex flex-wrap items-center gap-3">
        <CheckCircle2 aria-hidden="true" className="size-5 text-forest" />
        <h3 id="approval-heading" className="font-display text-2xl font-medium">
          Group approval
        </h3>
        <Pill tone={approved ? "forest" : status.state === "changes_requested" ? "terracotta" : "sun"}>
          {approved ? "Approved by everyone" : "Draft · not approved"}
        </Pill>
      </div>
      <p className="mt-3 text-ink">
        Version {itinerary.version} of “{itinerary.title}”. {describeApproval(status)}
      </p>
      {outdated ? (
        <p className="mt-2 text-sm text-ink-muted">
          Someone joined, left or updated their check-in after some responses, so those need to be given again.
        </p>
      ) : null}
      <ul className="mt-3 flex flex-wrap gap-2" aria-label="Approvals">
        {roster.map((r) => {
          const a = current.find((x) => x.userId === r.userId);
          return (
            <li key={r.userId}>
              <Pill tone={a?.response === "approve" ? "forest" : a ? "terracotta" : "neutral"}>
                {r.isMe ? "You" : r.displayName}: {a?.response === "approve" ? "Approved" : a ? "Wants changes" : "Waiting"}
              </Pill>
            </li>
          );
        })}
      </ul>

      <div className="mt-5 rounded-2xl border border-line bg-ivory/60 p-4">
        <p className="text-xs font-semibold tracking-[0.14em] text-forest uppercase">TripSync’s check, just now</p>
        {assessment ? (
          <div className="mt-3 flex flex-col gap-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <BudgetFitPill fit={assessment.fit} />
              {assessment.completeness === "partial" ? (
                <span className="text-terracotta-ink">
                  {assessment.unknowns.length} {assessment.unknowns.length === 1 ? "cost is" : "costs are"} unknown, so affordability isn’t confirmed.
                </span>
              ) : null}
            </div>
            {blocked ? <ConflictList conflicts={assessment.blocking} /> : null}
            <p className="text-xs text-ink-faint">
              Checked privately against everyone’s current budgets and the plan’s own checks. Costs are indicative
              estimates; nothing is verified or booked, even once everyone approves.
            </p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-muted">TripSync can’t check the plan right now.</p>
        )}
      </div>

      {blocked ? (
        <p className="mt-4 text-sm text-terracotta-ink">This version can’t be approved while it breaks a firm constraint. Propose a change first.</p>
      ) : (
        <div className="mt-5 flex flex-wrap gap-3">
          {mine !== "approve" && assessment ? (
            <ActionButton
              action={respondToPlanAction.bind(null, tripId, itinerary.id, "approve")}
              variant="primary"
              pending="Checking…"
              confirm={{
                title: "Approve this plan?",
                body: "You’re approving this version. If the plan or anyone’s check-in changes, everyone is asked again. Nothing is booked.",
                yes: "Approve the plan",
              }}
            >
              Approve this plan
            </ActionButton>
          ) : null}
          {mine !== "request_changes" && assessment ? (
            <ActionButton action={respondToPlanAction.bind(null, tripId, itinerary.id, "request_changes")} pending="Saving…">
              I’d like changes
            </ActionButton>
          ) : null}
        </div>
      )}
      <p className="mt-4 text-xs text-ink-faint">
        Approval needs every traveler. Not responding is never counted as approval
        {state.expected > state.members ? ", and travelers still to join are waited for" : ""}.
      </p>
    </section>
  );
}
