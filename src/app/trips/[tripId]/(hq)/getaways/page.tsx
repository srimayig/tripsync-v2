import { ArrowRight, Clock, Compass, Home, Moon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AiSuggestionsNotice, BudgetFitPill, BlockersList, PerPerson, SourcesList, StaleNotice, WithheldNotice } from "@/components/planning/parts";
import { ExploreButton, SelectOptionButton } from "@/components/planning/plan-actions";
import { VoteOnOption, VotePanel } from "@/components/decisions/vote-panel";
import { getDestinationVote, type DestinationVote } from "@/server/collaboration/queries";
import { Alert } from "@/components/ui/form";
import { Eyebrow, Pill } from "@/components/ui/primitives";
import { STAY_TYPES, TRANSPORT_MODES, labelOf } from "@/domain/checkin/options";
import { groupReadiness, participationSummary } from "@/domain/planning/readiness";
import { requireUser } from "@/server/auth";
import { failureMessage, planningAvailability } from "@/server/planning";
import {
  getGenerationStatus,
  getLatestRecommendations,
  getSelection,
  getWithheldPlanning,
  type OptionView,
} from "@/server/planning/queries";
import { getRoster, getTripForMember } from "@/server/trips";

export const metadata: Metadata = { title: "Getaways" };
// Generating options can take a while; bounds the server actions on this page.
export const maxDuration = 180;

export default function GetawaysPage({ params }: PageProps<"/trips/[tripId]/getaways">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="h-64 animate-pulse rounded-card bg-mist" />}>
      <Getaways params={params} />
    </Suspense>
  );
}

async function Getaways({ params }: Pick<PageProps<"/trips/[tripId]/getaways">, "params">) {
  const { tripId } = await params;
  const user = await requireUser(`/trips/${tripId}/getaways`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  const [roster, set, selection, generation] = await Promise.all([
    getRoster(trip.id),
    getLatestRecommendations(trip.id),
    getSelection(trip.id),
    getGenerationStatus(trip.id),
  ]);
  const [withheld, voteState] = await Promise.all([
    getWithheldPlanning(trip.id),
    set ? getDestinationVote(trip.id, set.id, user.id) : Promise.resolve(null),
  ]);
  // Before the collaboration migration, the organizer chooses directly.
  const legacy = voteState === "unavailable";
  const vote = voteState === "unavailable" ? null : voteState;
  const readiness = groupReadiness({
    expected: trip.expectedGroupSize,
    joined: roster.length,
    submitted: roster.filter((r) => r.checkin === "submitted").length,
  });
  const isOrganizer = trip.role === "organizer";
  const availability = planningAvailability();
  const last = generation.recommendations;
  const running = last?.status === "running";
  const lastFailed = last?.status === "failed" && (!set || Date.parse(last.createdAt) > Date.parse(set.createdAt));
  const recommended = set?.options.filter((o) => o.verdict === "recommended") ?? [];
  const rejected = set?.options.filter((o) => o.verdict === "rejected") ?? [];
  const fixed = trip.destinationMode === "known";

  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <Eyebrow>Getaway options</Eyebrow>
          <h2 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">
            {fixed ? `Ways to do ${trip.destination}` : "Where the group could go"}
          </h2>
          <p className="mt-3 text-ink-muted">
            {participationSummary(readiness)} Options are suggested by AI, then checked by TripSync against the
            group’s dates, travel limits, needs and private budgets.
          </p>
        </div>
        {isOrganizer && availability.available && readiness.canPlan && !running ? (
          <ExploreButton
            tripId={trip.id}
            label={set ? "Refresh options" : "Explore group getaways"}
            variant={set && set.staleReasons.length === 0 ? "secondary" : "primary"}
          />
        ) : null}
      </section>

      {!availability.available ? <Alert tone="info">{availability.message}</Alert> : null}
      {running ? (
        <Alert tone="info">Options are being prepared right now. Refresh this page in a minute to see them.</Alert>
      ) : null}
      {lastFailed && !running ? <Alert>{failureMessage(last.errorCode)}</Alert> : null}
      {!readiness.canPlan ? (
        <Alert tone="info">Options can be explored once at least one traveler has finished their check-in.</Alert>
      ) : null}
      {!isOrganizer && !set ? (
        <p className="text-ink-muted">The organizer will explore options once the group has checked in.</p>
      ) : null}

      {withheld.recommendations && !set ? <WithheldNotice what="getaway options" canRegenerate={isOrganizer} /> : null}

      {set ? (
        <>
          {set.researchMode === "none" ? <AiSuggestionsNotice what="getaway options" /> : null}
          <StaleNotice reasons={set.staleReasons} what="options" />
          {set.participation && !set.participation.everyoneIn ? (
            <p className="text-sm text-ink-muted">
              Based on {set.participantCount} checked-in {set.participantCount === 1 ? "traveler" : "travelers"}; not
              everyone had checked in when these were generated.
            </p>
          ) : null}

          {recommended.length > 0 && !legacy ? (
            <VotePanel
              tripId={trip.id}
              setId={set.id}
              vote={vote}
              roster={roster}
              isOrganizer={isOrganizer}
              titles={Object.fromEntries(set.options.map((o) => [o.id, o.title]))}
            />
          ) : null}

          {recommended.length > 0 ? (
            <section aria-label="Recommended options" className="grid gap-6 lg:grid-cols-3">
              {recommended.map((o) => (
                <OptionCard
                  key={o.id}
                  tripId={trip.id}
                  option={o}
                  selected={selection?.optionId === o.id}
                  canSelect={isOrganizer && legacy}
                  vote={vote}
                  isOrganizer={isOrganizer}
                />
              ))}
            </section>
          ) : (
            <section className="rounded-card border border-line bg-white/40 p-8">
              <h3 className="font-display text-2xl font-medium">
                No feasible option was found within the current constraints
              </h3>
              <p className="mt-2 text-ink-muted">
                TripSync won’t present a plan that breaks someone’s non-negotiables. This search didn’t find one that
                fits them all; here’s what stood in the way, based on estimates.
              </p>
              <div className="mt-6">
                {set.aiBlockers.length > 0 ? (
                  <BlockersList blockers={set.aiBlockers} />
                ) : (
                  <p className="text-sm text-ink-muted">
                    Every proposed option failed at least one check. See the details below.
                  </p>
                )}
              </div>
            </section>
          )}

          {selection ? (
            <p className="text-sm text-ink-muted">
              Developing <span className="font-medium text-ink">{selection.title}</span>. Choosing a destination isn’t
              final: the plan is approved only when every traveler approves it.{" "}
              <Link href={`/trips/${trip.id}/itinerary`} className="text-brand underline-offset-4 hover:underline">
                See the itinerary
              </Link>
            </p>
          ) : null}

          {rejected.length > 0 ? (
            <details className="rounded-2xl border border-line p-5">
              <summary className="cursor-pointer text-sm font-medium">
                {rejected.length} {rejected.length === 1 ? "idea was" : "ideas were"} set aside by TripSync’s checks
              </summary>
              <ul className="mt-4 flex flex-col gap-4">
                {rejected.map((o) => (
                  <li key={o.id} className="text-sm">
                    <p className="font-medium text-ink">
                      {o.title} · {o.destination}
                    </p>
                    <ul className="mt-1 list-disc pl-5 text-ink-muted">
                      {o.checks
                        .filter((c) => c.status === "violated")
                        .map((c) => (
                          <li key={c.id}>{c.detail}</li>
                        ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {set.assumptions.length > 0 ? (
            <section>
              <h3 className="text-sm font-medium text-ink">Assumptions the planner made</h3>
              <ul className="mt-2 list-disc pl-5 text-sm text-ink-muted">
                {set.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <section>
            <h3 className="text-sm font-medium text-ink">Sources</h3>
            <div className="mt-3">
              <SourcesList sources={set.sources} queries={set.searchQueries} searchEntryPoint={set.searchEntryPoint} />
            </div>
          </section>
        </>
      ) : readiness.canPlan && isOrganizer && availability.available && !running ? (
        <section className="rounded-card border border-dashed border-line p-8 text-ink-muted">
          <Compass aria-hidden="true" className="size-6 text-brand" />
          <p className="mt-3 max-w-xl">
            When you explore, TripSync researches up to three distinct getaways, then checks each against the group’s
            constraints before showing it. Nothing is generated until you press the button.
          </p>
        </section>
      ) : null}
    </div>
  );
}

function OptionCard({
  tripId,
  option: o,
  selected,
  canSelect,
  vote,
  isOrganizer,
}: {
  tripId: string;
  option: OptionView;
  selected: boolean;
  canSelect: boolean;
  vote: DestinationVote | null;
  isOrganizer: boolean;
}) {
  const c = o.content;
  return (
    <article className={`flex flex-col overflow-hidden rounded-card border bg-paper shadow-soft ${selected ? "border-brand ring-2 ring-brand/30" : "border-line"}`}>
      {/* Departure-board header: destination as the "to" on a boarding pass. */}
      <div className="bg-midnight px-6 pt-5 pb-6 text-white">
        <div className="flex items-center justify-between gap-3">
          <p className="board text-sky">Getaway option</p>
          {c ? (
            <p className="board text-white/60">
              {c.nights} {c.nights === 1 ? "night" : "nights"}
            </p>
          ) : null}
        </div>
        <p className="mt-3 font-mono text-xs tracking-widest text-white/55 uppercase">To</p>
        <p className="font-display text-3xl leading-tight font-medium break-words">{o.destination}</p>
        <p className="mt-1 text-sm text-white/65">{o.region}</p>
      </div>
      <div className="flex flex-1 flex-col p-6">
      <div className="flex flex-wrap items-center gap-2">
        <BudgetFitPill fit={o.budgetFit} />
        {selected ? <Pill tone="info">Selected to develop</Pill> : null}
      </div>
      <h3 className="mt-4 font-display text-2xl leading-snug font-medium">{o.title}</h3>
      {c ? <p className="mt-3 text-sm leading-relaxed text-ink-muted">{c.summary}</p> : null}

      <PerPerson cents={o.perPersonCents} completeness={o.costCompleteness} className="mt-6" />

      {c ? (
        <ul className="mt-5 flex flex-col gap-2 text-sm text-ink-muted">
          <li className="flex items-center gap-2">
            <Clock aria-hidden="true" className="size-4 text-brand" />
            {labelOf(TRANSPORT_MODES, c.transport.mode)}, about {c.transport.oneWayHoursMin}–{c.transport.oneWayHoursMax} hrs
            each way
          </li>
          <li className="flex items-center gap-2">
            <Moon aria-hidden="true" className="size-4 text-brand" />
            {c.nights} {c.nights === 1 ? "night" : "nights"}
          </li>
          <li className="flex items-center gap-2">
            <Home aria-hidden="true" className="size-4 text-brand" />
            {labelOf(STAY_TYPES, c.stay.type)}
          </li>
        </ul>
      ) : null}

      {c ? (
        <div className="mt-5 text-sm">
          <p className="font-medium text-ink">Why it fits</p>
          <ul className="mt-1 list-disc pl-5 text-ink-muted">
            {c.whyItFits.slice(0, 2).map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <p className="mt-3 font-medium text-ink">Not ideal if</p>
          <p className="text-ink-muted">{c.notIdealIf[0]}</p>
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center gap-3 pt-6">
        <Link
          href={`/trips/${tripId}/getaways/${o.id}`}
          className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
        >
          Full details <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
        {canSelect ? <SelectOptionButton tripId={tripId} optionId={o.id} selected={selected} /> : null}
        <VoteOnOption tripId={tripId} optionId={o.id} vote={vote} isOrganizer={isOrganizer} selected={selected} />
      </div>
      </div>
    </article>
  );
}
