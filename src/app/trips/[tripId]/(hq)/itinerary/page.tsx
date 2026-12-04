import { BedDouble, Car, Coffee, type LucideIcon, Map, Mountain, Sparkles, Utensils } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AiSuggestionsNotice, BudgetFitPill, ChecksList, PerPerson, Refs, SourcesList, StaleNotice, WithheldNotice } from "@/components/planning/parts";
import { BuildItineraryButton } from "@/components/planning/plan-actions";
import { EmptyState } from "@/components/trip-hq/empty-state";
import { Alert } from "@/components/ui/form";
import { Eyebrow, Pill } from "@/components/ui/primitives";
import { formatCalendarDate } from "@/domain/calendar";
import { requireUser } from "@/server/auth";
import { failureMessage, planningAvailability } from "@/server/planning";
import {
  getGenerationStatus,
  getLatestItinerary,
  getSelection,
  getWithheldPlanning,
  type ItineraryItemView,
} from "@/server/planning/queries";
import { getTripForMember } from "@/server/trips";

export const metadata: Metadata = { title: "Itinerary" };
// Building an itinerary can take a while; bounds the server action on this page.
export const maxDuration = 180;

export default function ItineraryPage({ params }: PageProps<"/trips/[tripId]/itinerary">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-card bg-mist" />}>
      <Itinerary params={params} />
    </Suspense>
  );
}

/** Item type at a glance. Unknown kinds fall back to a neutral mark. */
const KIND_ICON: Partial<Record<string, LucideIcon>> = { activity: Mountain, meal: Utensils, travel: Car, stay: BedDouble, free_time: Coffee };

const SLOT_LABEL: Record<ItineraryItemView["slot"], string> = {
  travel: "Travel",
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
  overnight: "Overnight",
};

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
        <WithheldNotice what={withheld.itinerary ? "itinerary details" : "getaway options"} canRegenerate={isOrganizer} />
      ) : null}
      <EmptyState
        icon={Map}
        title="Your itinerary starts from a getaway option"
        body="Once the organizer explores getaway options and chooses one to develop, TripSync builds a day-by-day plan here and checks it against the group’s constraints."
        unlocks={[
          "Morning, afternoon and evening plans, paced for the group",
          "Travel, stays and meals that work for everyone’s needs",
          "Sources, and what still needs checking before booking",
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

      {withheld.itinerary && !itinerary ? <WithheldNotice what="itinerary details" canRegenerate={isOrganizer} /> : null}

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
              {itinerary.days.map((d) => {
                const items = itinerary.items.filter((i) => i.day === d.day);
                return (
                  <section key={d.day} aria-labelledby={`day-${d.day}`}>
                    <div className="flex items-center gap-4">
                      <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-lg bg-midnight font-mono text-2xl text-white">
                        {String(d.day).padStart(2, "0")}
                      </span>
                      <div className="min-w-0">
                        <h3 id={`day-${d.day}`} className="font-display text-2xl leading-tight font-medium">
                          Day {d.day}
                          {d.theme ? <span className="text-ink-muted italic"> · {d.theme}</span> : null}
                        </h3>
                        {d.date ? <p className="board mt-1 text-ink-faint">{formatCalendarDate(d.date)}</p> : null}
                      </div>
                    </div>
                    <ol className="mt-5 ml-7 flex flex-col gap-5 border-l-2 border-brand-soft pl-6">
                      {items.map((i) => {
                        const KindIcon = KIND_ICON[i.kind] ?? Sparkles;
                        return (
                        <li key={i.position} className="relative text-sm">
                          <span aria-hidden="true" className="absolute top-0 -left-[2.3rem] grid size-7 place-items-center rounded-full border-2 border-brand-soft bg-paper text-brand">
                            <KindIcon className="size-3.5" />
                          </span>
                          <span className="board text-ink-faint">{SLOT_LABEL[i.slot]}</span>
                          <div className="mt-0.5">
                            <p className="font-medium text-ink">
                              {i.title}
                              <Refs refs={i.sourceRefs} sources={itinerary.sources} />
                              {i.optional ? (
                                <span className="ml-2">
                                  <Pill>Optional</Pill>
                                </span>
                              ) : null}
                            </p>
                            <p className="mt-0.5 text-ink-muted">{i.details}</p>
                            {i.durationMinutes ? (
                              <p className="mt-0.5 text-xs text-ink-faint">
                                About {i.durationMinutes >= 90 ? `${Math.round(i.durationMinutes / 30) / 2} hrs` : `${i.durationMinutes} min`}
                              </p>
                            ) : null}
                            <p className="mt-1 flex gap-3 text-xs">
                              <Link href={`${propose}?type=replace&day=${i.day}&position=${i.position}`} className="text-brand hover:underline">
                                Propose a replacement<span className="sr-only"> for {i.title}</span>
                              </Link>
                              <Link href={`${propose}?type=remove&day=${i.day}&position=${i.position}`} className="text-ink-muted hover:underline">
                                Propose removing<span className="sr-only"> {i.title}</span>
                              </Link>
                            </p>
                          </div>
                        </li>
                        );
                      })}
                    </ol>
                    <Link href={`${propose}?type=add&day=${d.day}`} className="mt-3 inline-block text-sm text-brand hover:underline">
                      + Propose adding something to day {d.day}
                    </Link>
                  </section>
                );
              })}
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
              </div>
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
