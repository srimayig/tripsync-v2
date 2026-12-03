import { Lightbulb, Sparkles } from "lucide-react";
import {
  adoptAlternativeAction,
  applyProposalAction,
  withdrawProposalAction,
} from "@/app/trips/[tripId]/(hq)/decisions/actions";
import { Pill } from "@/components/ui/primitives";
import { LocalDate } from "@/components/ui/local-date";
import { describeOp, type PlanState } from "@/domain/proposals/change";
import type { ProposalView } from "@/server/collaboration/queries";
import type { LiveEvaluation } from "@/server/collaboration/service";
import type { RosterEntry } from "@/server/trips";
import { ActionButton } from "./action-button";
import { Impact, STATUS_COPY } from "./impact";
import { RespondToProposal } from "./respond";
import { AlternativesButton } from "./alternatives-button";

const STATUS_PILL: Record<ProposalView["status"], { label: string; tone: "neutral" | "forest" | "ocean" | "terracotta" | "sun" }> = {
  suggested: { label: "AI suggestion · not proposed", tone: "ocean" },
  open: { label: "Proposed · awaiting approval", tone: "sun" },
  applied: { label: "Applied to the plan", tone: "forest" },
  rejected: { label: "Not adopted", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  superseded: { label: "Out of date", tone: "neutral" },
};

const RESPONSE_LABEL = { approve: "Approved", request_changes: "Asked for changes", reject: "Kept the current plan" } as const;

export function ProposalCard({
  tripId,
  proposal: p,
  live,
  base,
  roster,
  meId,
  suggestions,
  liveOf,
  canRequestAlternatives,
}: {
  tripId: string;
  proposal: ProposalView;
  live: LiveEvaluation | undefined;
  base: PlanState | null;
  roster: RosterEntry[];
  meId: string;
  suggestions: ProposalView[];
  liveOf: (id: string) => LiveEvaluation | undefined;
  canRequestAlternatives: boolean;
}) {
  const name = (id: string | null) => roster.find((r) => r.userId === id)?.displayName ?? "A former traveler";
  const evaluation = live?.state === "current" ? live.evaluation : p.storedEvaluation;
  const isLive = live?.state === "current";
  const open = p.status === "open";
  const mine = p.responses.find((r) => r.userId === meId)?.response ?? null;
  const approvals = p.responses.filter((r) => r.response === "approve" && roster.some((m) => m.userId === r.userId)).length;
  const blocked = evaluation?.status === "conflict";
  const status = STATUS_PILL[p.status];

  return (
    <article className="rounded-[1.5rem] border border-line bg-white/50 p-6 shadow-soft" aria-labelledby={`p-${p.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={status.tone}>{status.label}</Pill>
        {evaluation && (open || p.status === "suggested") ? (
          <Pill tone={STATUS_COPY[evaluation.status].tone}>{STATUS_COPY[evaluation.status].label}</Pill>
        ) : null}
        {p.origin === "ai_alternative" ? (
          <Pill tone="ocean">
            <Sparkles aria-hidden="true" className="size-3" /> AI-generated
          </Pill>
        ) : null}
        {p.inspirationId ? (
          <Pill>
            <Lightbulb aria-hidden="true" className="size-3" /> From the inspiration board
          </Pill>
        ) : null}
      </div>
      <h3 id={`p-${p.id}`} className="mt-4 font-display text-2xl font-medium">
        {p.title}
      </h3>
      <p className="mt-1 text-sm text-ink-muted">
        {p.status === "suggested" ? "Suggested for" : "Proposed by"} {name(p.proposedBy)} ·{" "}
        <LocalDate iso={p.createdAt} /> · against plan version {p.baseVersion}
      </p>
      {p.reason ? <p className="mt-3 text-ink">“{p.reason}”</p> : null}

      {p.change && base ? (
        <ul className="mt-4 list-disc pl-5 text-sm text-ink-muted">
          {p.change.ops.map((op, i) => (
            <li key={i}>{describeOp(op, base)}</li>
          ))}
        </ul>
      ) : null}

      {(open || p.status === "suggested") && live?.state === "stale" ? (
        <p className="mt-4 text-sm text-terracotta-ink">The plan changed since this was written, so it can’t be applied.</p>
      ) : null}
      {live?.state === "invalid" ? <p className="mt-4 text-sm text-terracotta-ink">{live.message}</p> : null}

      {evaluation && (open || p.status === "suggested") ? (
        <div className="mt-6 rounded-2xl border border-line bg-ivory/60 p-5">
          <p className="mb-4 text-xs font-semibold tracking-[0.14em] text-forest uppercase">
            Impact on the group {isLive ? "· checked just now" : "· when proposed"}
          </p>
          <Impact evaluation={evaluation} />
        </div>
      ) : null}

      {open ? (
        <section className="mt-6" aria-label="Responses">
          <p className="text-sm font-medium text-ink">
            {approvals} of {roster.length} approved · needs everyone
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {roster.map((m) => {
              const r = p.responses.find((x) => x.userId === m.userId);
              return (
                <li key={m.userId}>
                  <Pill tone={r?.response === "approve" ? "forest" : r ? "sun" : "neutral"}>
                    {m.isMe ? "You" : m.displayName}: {r ? RESPONSE_LABEL[r.response] : "Waiting"}
                  </Pill>
                </li>
              );
            })}
          </ul>
          {p.responses.filter((r) => r.note).map((r) => (
            <p key={r.userId} className="mt-2 text-sm text-ink-muted">
              {name(r.userId)}: “{r.note}”
            </p>
          ))}
          {live?.state === "current" || live?.state === "unavailable" ? (
            <div className="mt-5">
              <RespondToProposal tripId={tripId} proposalId={p.id} current={mine} blocked={blocked} />
            </div>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-3">
            {approvals >= roster.length && !blocked && live?.state === "current" ? (
              <ActionButton action={applyProposalAction.bind(null, tripId, p.id)} variant="primary" pending="Applying…">
                Apply to the plan
              </ActionButton>
            ) : null}
            {p.proposedBy === meId && p.origin === "member" ? (
              <ActionButton action={withdrawProposalAction.bind(null, tripId, p.id)} variant="ghost" pending="Withdrawing…">
                Withdraw
              </ActionButton>
            ) : null}
          </div>
        </section>
      ) : null}

      {p.status === "suggested" && live?.state === "current" ? (
        <div className="mt-5">
          <ActionButton
            action={adoptAlternativeAction.bind(null, tripId, p.id)}
            variant={live.evaluation.status === "conflict" ? "secondary" : "primary"}
            pending="Proposing…"
            confirm={{
              title: "Propose this to the group?",
              body: "It becomes your proposal. Nothing changes until every traveler approves it.",
              yes: "Propose it",
            }}
          >
            Propose this instead
          </ActionButton>
        </div>
      ) : null}

      {p.origin === "member" && open && live?.state === "current" ? (
        <div className="mt-6 border-t border-line pt-5">
          {p.alternatives ? (
            <p className="text-sm text-ink-muted">
              {p.alternatives.found > 0
                ? `AI suggested ${p.alternatives.found} ${p.alternatives.found === 1 ? "alternative" : "alternatives"} below.`
                : "AI looked for alternatives but found none that it could suggest."}
              {p.alternatives.note ? ` ${p.alternatives.note}` : ""}
            </p>
          ) : canRequestAlternatives ? (
            <AlternativesButton tripId={tripId} proposalId={p.id} conflict={blocked} />
          ) : null}
        </div>
      ) : null}

      {suggestions.length > 0 ? (
        <div className="mt-6 flex flex-col gap-4 border-l-2 border-ocean/30 pl-4 sm:pl-6">
          {suggestions.map((s) => (
            <ProposalCard
              key={s.id}
              tripId={tripId}
              proposal={s}
              live={liveOf(s.id)}
              base={base}
              roster={roster}
              meId={meId}
              suggestions={[]}
              liveOf={liveOf}
              canRequestAlternatives={false}
            />
          ))}
        </div>
      ) : null}
    </article>
  );
}
