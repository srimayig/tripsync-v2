import { Vote } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DecisionHistory } from "@/components/decisions/history";
import { PlanApprovalPanel } from "@/components/decisions/plan-approval";
import { ProposalCard } from "@/components/decisions/proposal-card";
import { EmptyState } from "@/components/trip-hq/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { Alert } from "@/components/ui/form";
import { Eyebrow } from "@/components/ui/primitives";
import { PROPOSAL_POLICY } from "@/domain/decisions/voting";
import { assessPlan } from "@/domain/proposals/reconcile";
import { requireUser } from "@/server/auth";
import { evaluateLive, loadGroupForMember } from "@/server/collaboration";
import { getDecisionHistory, getPlanApprovals, getProposals, planOf } from "@/server/collaboration/queries";
import { planningAvailability } from "@/server/planning";
import { getLatestItinerary } from "@/server/planning/queries";
import { getRoster, getTripForMember } from "@/server/trips";

export const metadata: Metadata = { title: "Decisions" };
// Finding AI alternatives is one bounded call; this bounds the server action.
export const maxDuration = 120;

export default function DecisionsPage({ params }: PageProps<"/trips/[tripId]/decisions">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-[1.5rem] bg-sand" />}>
      <Decisions params={params} />
    </Suspense>
  );
}

async function Decisions({ params }: Pick<PageProps<"/trips/[tripId]/decisions">, "params">) {
  const { tripId } = await params;
  const user = await requireUser(`/trips/${tripId}/decisions`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  const [roster, latest, proposals, history] = await Promise.all([
    getRoster(trip.id),
    getLatestItinerary(trip.id),
    getProposals(trip.id),
    getDecisionHistory(trip.id),
  ]);
  // Membership checked above; constraints are read only to evaluate, never shown.
  const [approvals, group] = await Promise.all([
    latest ? getPlanApprovals(latest.id) : Promise.resolve(null),
    loadGroupForMember(trip.id),
  ]);
  const live = evaluateLive(proposals, latest, group);
  const base = latest ? planOf(latest) : null;
  const ai = planningAvailability().available;

  const open = proposals.filter((p) => p.status === "open");
  const childrenOf = (id: string) => proposals.filter((p) => p.parentId === id && p.status === "suggested");
  const closed = proposals.filter((p) => !["open", "suggested"].includes(p.status) && p.origin === "member").slice(0, 10);
  // The change that produced the current version, if any (its card is gone once applied).
  const lastApplied = latest ? proposals.find((p) => p.status === "applied" && p.appliedItineraryId === latest.id) : undefined;
  const assessment = latest && group ? assessPlan({ plan: base!, status: latest.status, storedChecks: latest.checks, constraints: group.gc }) : null;

  if (!latest && proposals.length === 0 && history.length === 0) {
    return (
      <EmptyState
        icon={Vote}
        title="Nothing to decide yet"
        body="Start with a group vote on getaway options. Once there’s an itinerary, anyone can propose a change; it shows up here with its cost impact and any constraints it would break."
        unlocks={[
          "A group vote on where to go",
          "Proposals that never change the plan until everyone approves",
          "Automatic, private checks against budgets and non-negotiables",
          "A full history of what was decided",
        ]}
        action={{ href: `/trips/${trip.id}/getaways`, label: "See getaway options" }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <Eyebrow>Decisions</Eyebrow>
          <h2 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">Decide together</h2>
          <p className="mt-3 text-ink-muted">
            Proposed changes, the group’s responses, and the plan’s approval. TripSync checks every proposal privately
            against everyone’s constraints and re-checks it whenever someone updates their check-in.
          </p>
        </div>
        {latest ? (
          <Link href={`/trips/${trip.id}/decisions/new`} className={buttonClasses("primary")}>
            Propose a change
          </Link>
        ) : null}
      </section>

      {lastApplied && latest ? (
        <Alert tone="info">
          Everyone approved “{lastApplied.title}”, so it’s now part of the plan (version {latest.version}).
        </Alert>
      ) : null}

      {latest && approvals ? (
        <PlanApprovalPanel
          tripId={trip.id}
          itinerary={{ id: latest.id, version: latest.version, title: latest.title }}
          state={approvals}
          roster={roster}
          assessment={assessment}
        />
      ) : (
        <Alert tone="info">
          Proposals start once there’s an itinerary.{" "}
          <Link href={`/trips/${trip.id}/getaways`} className="font-medium underline">
            Vote on getaway options
          </Link>
          .
        </Alert>
      )}

      <section aria-labelledby="open-heading" className="flex flex-col gap-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h3 id="open-heading" className="font-display text-2xl font-medium">
            Open proposals
          </h3>
          <details className="text-sm">
            <summary className="cursor-pointer text-ink-muted">How changes are approved</summary>
            <ul className="mt-2 max-w-md list-disc pl-5 text-ink-muted">
              {PROPOSAL_POLICY.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </details>
        </div>
        {!group && open.length > 0 ? (
          <Alert tone="info">TripSync can’t re-check proposals right now, so each shows its impact as of when it was made.</Alert>
        ) : null}
        {open.length === 0 ? (
          <p className="text-sm text-ink-muted">
            No open proposals. Use “Propose a change” here or on any item in the itinerary.
          </p>
        ) : (
          open.map((p) => (
            <ProposalCard
              key={p.id}
              tripId={trip.id}
              proposal={p}
              live={live.get(p.id)}
              base={base}
              roster={roster}
              meId={user.id}
              suggestions={childrenOf(p.id)}
              liveOf={(id) => live.get(id)}
              canRequestAlternatives={ai}
            />
          ))
        )}
      </section>

      {closed.length > 0 ? (
        <section aria-labelledby="closed-heading" className="flex flex-col gap-4">
          <h3 id="closed-heading" className="font-display text-2xl font-medium">
            Earlier proposals
          </h3>
          <ul className="flex flex-col gap-2 text-sm">
            {closed.map((p) => (
              <li key={p.id} className="flex flex-wrap gap-2 border-b border-line pb-2">
                <span className="font-medium text-ink">{p.title}</span>
                <span className="text-ink-muted">
                  ·{" "}
                  {p.status === "applied"
                    ? "Applied"
                    : p.status === "rejected"
                      ? "Not adopted"
                      : p.status === "withdrawn"
                        ? "Withdrawn"
                        : "Closed: the plan changed first"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="history-heading" className="flex flex-col gap-4">
        <h3 id="history-heading" className="font-display text-2xl font-medium">
          History
        </h3>
        <DecisionHistory events={history} roster={roster} />
      </section>
    </div>
  );
}
