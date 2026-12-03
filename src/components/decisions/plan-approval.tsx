import { CheckCircle2 } from "lucide-react";
import { respondToPlanAction } from "@/app/trips/[tripId]/(hq)/decisions/actions";
import { Pill } from "@/components/ui/primitives";
import { approvalStatus, describeApproval } from "@/domain/decisions/voting";
import type { PlanApproval } from "@/server/collaboration/queries";
import type { RosterEntry } from "@/server/trips";
import { ActionButton } from "./action-button";

/**
 * Final group approval of the current plan version. Approved only when
 * every current traveler approves it and nobody the organizer expects is
 * still to join. Approvals belong to a version: a change resets them.
 */
export function PlanApprovalPanel({
  tripId,
  itinerary,
  approvals,
  roster,
  expected,
  blocked,
}: {
  tripId: string;
  itinerary: { id: string; version: number; title: string };
  approvals: PlanApproval[];
  roster: RosterEntry[];
  expected: number | null;
  /** The plan fails a firm check, so it can't be approved as is. */
  blocked: boolean;
}) {
  const current = approvals.filter((a) => roster.some((r) => r.userId === a.userId));
  const status = approvalStatus({
    members: roster.length,
    approvals: current.filter((a) => a.response === "approve").length,
    changesRequested: current.filter((a) => a.response === "request_changes").length,
    expected,
  });
  const me = roster.find((r) => r.isMe);
  const mine = current.find((a) => a.userId === me?.userId)?.response ?? null;
  const approved = status.state === "approved";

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
      {blocked ? (
        <p className="mt-4 text-sm text-terracotta-ink">This version fails a firm check, so it can’t be approved. Propose a change first.</p>
      ) : (
        <div className="mt-5 flex flex-wrap gap-3">
          {mine !== "approve" ? (
            <ActionButton
              action={respondToPlanAction.bind(null, tripId, itinerary.id, "approve")}
              variant="primary"
              pending="Saving…"
              confirm={{
                title: "Approve this plan?",
                body: "You’re approving this version. If anything changes, everyone is asked again. Nothing is booked.",
                yes: "Approve the plan",
              }}
            >
              Approve this plan
            </ActionButton>
          ) : null}
          {mine !== "request_changes" ? (
            <ActionButton action={respondToPlanAction.bind(null, tripId, itinerary.id, "request_changes")} pending="Saving…">
              I’d like changes
            </ActionButton>
          ) : null}
        </div>
      )}
      <p className="mt-4 text-xs text-ink-faint">
        Approval needs every traveler. Not responding is never counted as approval{expected ? ", and travelers still to join are waited for" : ""}.
      </p>
    </section>
  );
}
