import { Map } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AiSuggestionsNotice, BudgetFitPill, ChecksList, PerPerson, SourcesList, StaleNotice, WithheldNotice } from "@/components/planning/parts";
import { ItineraryDays } from "@/components/planning/itinerary-days";
import { StaySection, TransportSection } from "@/components/planning/logistics";
import { BuildItineraryButton } from "@/components/planning/plan-actions";
import { EmptyState } from "@/components/trip-hq/empty-state";
import { Alert } from "@/components/ui/form";
import { Eyebrow } from "@/components/ui/primitives";
import { ACCESSIBILITY, DIETARY } from "@/domain/checkin/options";
import { requireUser } from "@/server/auth";
import { failureMessage, planningAvailability } from "@/server/planning";
import {
  getGenerationStatus,
  getLatestItinerary,
  getSelection,
  getWithheldPlanning,
} from "@/server/planning/queries";
import { getTripForMember } from "@/server/trips";

export const metadata: Metadata = { title: "Itinerary" };

const NEED_LABEL: Record<string, string> = Object.fromEntries([...DIETARY, ...ACCESSIBILITY].map((o) => [o.id, o.label]));
// Building an itinerary can take a while; bounds the server action on this page.
export const maxDuration = 180;

export default function ItineraryPage({ params }: PageProps<"/trips/[tripId]/itinerary">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-card bg-mist" />}>
      <Itinerary params={params} />
    </Suspense>
  );
}

async function Itinerary({ params }: Pick<PageProps<"/trips/[tripId]/itinerary">, "params">) {
  const { tripId } = await params;
  const user = await requireUser(`/trips/${tripId}/itinerary`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  const [selection, itinerary, generation, withheld] = await Promise.all([
    getSelection(trip.id),
    getLatestItinerary(trip.id),
    getGenerationStatus(trip.id),
    getWithheldPlanning(trip.id),
  ]);
  const isOrganizer = trip.role === "organizer";
  const availability = planningAvailability();
  const last = generation.itinerary;
  const running = last?.status === "running";
  const lastFailed =
    last?.status === "failed" && (!itinerary || Date.parse(last.createdAt) > Date.parse(itinerary.createdAt));
  const forSelection = itinerary && selection && itinerary.optionId === selection.optionId;

  if (!selection && !itinerary) {
    return (
      <div className="flex flex-col gap-6">
      {withheld.itinerary || withheld.recommendations ? (
        <WithheldNotice what={withheld.itinerary ? "itinerary" : "getaways"} canRegenerate={isOrganizer} />
      ) : null}
      <EmptyState
        icon={Map}
        title="Your itinerary starts from a getaway option"
        body="Once the organizer chooses a getaway option, TripSync drafts a day-by-day plan here and checks it against the group’s budgets and needs."
        unlocks={[
          "Morning, afternoon and evening plans, paced for the group",
          "Travel, stays and meals planned around everyone’s needs",
          "Estimated costs, and what to check yourself before booking",
        ]}
        action={{ href: `/trips/${trip.id}/getaways`, label: "See getaway options" }}
      />
      </div>
    );
  }

  const propose = `/trips/${trip.id}/decisions/new`;
  const canBuild = isOrganizer && availability.available && selection && !running;

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <Eyebrow>Itinerary</Eyebrow>
          <h2 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">
            {itinerary ? itinerary.title : selection?.title}
          </h2>
          {selection ? (
            <p className="mt-3 text-ink-muted">
              Developing{" "}
              <Link href={`/trips/${trip.id}/getaways/${selection.optionId}`} className="text-brand hover:underline">
                {selection.title}
              </Link>
              . This is a draft until every traveler approves it in{" "}
              <Link href={`/trips/${trip.id}/decisions`} className="text-brand hover:underline">
                Decisions
              </Link>
              .
            </p>
          ) : null}
        </div>
        {canBuild ? (
          <BuildItineraryButton tripId={trip.id} label={forSelection ? "Rebuild itinerary" : "Build the itinerary"} />
        ) : null}
      </section>

      {!availability.available && isOrganizer ? <Alert tone="info">{availability.message}</Alert> : null}
      {running ? <Alert tone="info">The itinerary is being built. Refresh this page in a minute or two.</Alert> : null}
      {lastFailed && !running ? <Alert>{failureMessage(last.errorCode)}</Alert> : null}
      {itinerary && selection && !forSelection ? (
        <Alert tone="info">
          This itinerary was built for a different option than the one now selected.
          {isOrganizer ? " Build a new one for the current selection." : ""}
        </Alert>
      ) : null}

      {withheld.itinerary && !itinerary ? <WithheldNotice what="itinerary" canRegenerate={isOrganizer} /> : null}

      {itinerary ? (
        <>
          {itinerary.researchMode === "none" ? <AiSuggestionsNotice what="plans" /> : null}
          <StaleNotice reasons={itinerary.staleReasons} what="plans" />
          {itinerary.status === "needs_review" ? (
            <Alert>
              This plan didn’t pass all of TripSync’s checks. It’s shown so the group can see what went wrong. Review
              the flagged items before relying on it.
            </Alert>
          ) : null}

          <div className="grid gap-12 lg:grid-cols-[1.6fr_1fr]">
            <div className="flex flex-col gap-10">
              <p className="leading-relaxed text-ink-muted">{itinerary.overview}</p>
              {itinerary.logistics ? (
                <div className="flex flex-col gap-6">
                  <StaySection logistics={itinerary.logistics} />
                  <TransportSection logistics={itinerary.logistics} />
                </div>
              ) : null}
              <ItineraryDays
                days={itinerary.days}
                items={itinerary.items}
                sources={itinerary.sources}
                bookAhead={itinerary.logistics?.bookAhead ?? []}
                propose={propose}
              />
              <section>
                <Eyebrow>Meals</Eyebrow>
                <p className="mt-3 text-sm text-ink-muted">{itinerary.mealPlan}</p>
              </section>
            </div>

            <aside className="flex flex-col gap-10">
              <div className="rounded-card border border-line bg-paper p-6">
                <PerPerson cents={itinerary.perPersonCents} completeness={itinerary.costCompleteness} />
                <div className="mt-4">
                  <BudgetFitPill fit={itinerary.budgetFit} />
                </div>
                <Link
                  href={`/trips/${trip.id}/budget`}
                  className="mt-4 inline-block text-sm text-brand hover:underline"
                >
                  See the cost breakdown
                </Link>
                <Link href={`${propose}?type=cost`} className="mt-2 block text-sm text-brand hover:underline">
                  Propose a different estimate
                </Link>
                <Link href={`/trips/${trip.id}/tasks`} className="mt-2 block text-sm text-brand hover:underline">
                  Booking tasks suggested from this plan
                </Link>
              </div>
              {itinerary.logistics && itinerary.logistics.preparation.length > 0 ? (
                <section>
                  <Eyebrow>Before you go</Eyebrow>
                  <ul className="mt-3 list-disc pl-5 text-sm text-ink-muted">
                    {itinerary.logistics.preparation.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {itinerary.needsAddressed.length > 0 ? (
                <section>
                  <Eyebrow>Dietary and access needs</Eyebrow>
                  <ul className="mt-3 flex flex-col gap-2 text-sm text-ink-muted">
                    {itinerary.needsAddressed.map((n) => (
                      <li key={n.need}>
                        <span className="font-medium text-ink">{NEED_LABEL[n.need] ?? n.need}:</span> {n.how}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-ink-faint">How the plan intends to handle each need. Confirm with each place.</p>
                </section>
              ) : null}
              {itinerary.verificationNeeded.length > 0 ? (
                <section>
                  <Eyebrow>Check before booking</Eyebrow>
                  <ul className="mt-3 list-disc pl-5 text-sm text-ink-muted">
                    {itinerary.verificationNeeded.map((v) => (
                      <li key={v}>{v}</li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <section>
                <Eyebrow>TripSync’s checks</Eyebrow>
                <div className="mt-2">
                  <ChecksList checks={itinerary.checks} />
                </div>
              </section>
              <section>
                <Eyebrow>Sources</Eyebrow>
                <div className="mt-3">
                  <SourcesList sources={itinerary.sources} />
                </div>
              </section>
              <p className="text-xs text-ink-faint">
                Version {itinerary.version}
                {itinerary.repaired ? " · corrected once after TripSync’s checks" : ""}.{" "}
                {itinerary.version > 1 ? "AI-generated, with changes the group approved" : "AI-generated"}; nothing is booked
                or reserved.
              </p>
            </aside>
          </div>
        </>
      ) : !running && selection ? (
        <p className="text-ink-muted">
          {isOrganizer
            ? "Build the itinerary to get a day-by-day plan for this option."
            : "The organizer hasn’t built the itinerary yet."}
        </p>
      ) : null}
    </div>
  );
}
