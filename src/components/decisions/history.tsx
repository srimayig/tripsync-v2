import { LocalDate } from "@/components/ui/local-date";
import type { DecisionEvent } from "@/server/collaboration/queries";
import type { RosterEntry } from "@/server/trips";

const LABEL: Record<string, string> = {
  vote_opened: "opened a destination vote",
  vote_closed: "closed the destination vote",
  vote_superseded: "New options replaced the ones being voted on",
  option_selected: "chose an option to develop",
  proposal_created: "proposed a change",
  proposal_adopted: "proposed an AI suggestion",
  proposal_applied: "A change was approved by everyone and applied",
  proposal_rejected: "kept the current plan instead of a change",
  proposal_withdrawn: "withdrew a proposal",
  proposal_superseded: "A proposal was closed because the plan changed",
  plan_approved: "Everyone approved the plan",
};
const SYSTEM = new Set(["vote_superseded", "proposal_applied", "proposal_superseded", "plan_approved"]);

/** The trip's decision log: what was decided and when. Never ballots. */
export function DecisionHistory({ events, roster }: { events: DecisionEvent[]; roster: RosterEntry[] }) {
  if (events.length === 0) return <p className="text-sm text-ink-muted">No decisions yet.</p>;
  const name = (id: string | null) => {
    const r = roster.find((m) => m.userId === id);
    return r ? (r.isMe ? "You" : r.displayName) : "A former traveler";
  };
  return (
    <ol className="flex flex-col gap-3 text-sm">
      {events.map((e) => {
        const label = LABEL[e.kind] ?? "Something changed";
        const title = typeof e.detail.title === "string" ? ` · “${e.detail.title}”` : "";
        return (
          <li key={e.id} className="flex gap-4 border-b border-line pb-3">
            <span className="w-16 shrink-0 text-ink-faint">
              <LocalDate iso={e.createdAt} />
            </span>
            <span className="text-ink">
              {SYSTEM.has(e.kind) ? label : `${name(e.actorId)} ${label}`}
              <span className="text-ink-muted">{title}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
