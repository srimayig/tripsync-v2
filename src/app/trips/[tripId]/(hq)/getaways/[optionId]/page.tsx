import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import {
  BudgetFitPill,
  ChecksList,
  CostTable,
  PerPerson,
  Refs,
  SourcesList,
  AiSuggestionsNotice,
  StaleNotice,
} from "@/components/planning/parts";
import { SelectOptionButton } from "@/components/planning/plan-actions";
import { Eyebrow, Pill } from "@/components/ui/primitives";
import { ACCESSIBILITY, DIETARY, STAY_TYPES, TRANSPORT_MODES, labelOf } from "@/domain/checkin/options";
import { BUDGET_FIT_COPY } from "@/domain/planning/costs";
import { formatCalendarDate } from "@/domain/calendar";
import { requireUser } from "@/server/auth";
import { getLatestRecommendations, getSelection } from "@/server/planning/queries";
import { getTripForMember } from "@/server/trips";

export const metadata: Metadata = { title: "Getaway option" };

export default function OptionPage({ params }: PageProps<"/trips/[tripId]/getaways/[optionId]">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-[1.5rem] bg-sand" />}>
      <OptionDetail params={params} />
    </Suspense>
  );
}

const needLabel = (id: string) =>
  [...DIETARY, ...ACCESSIBILITY].find((n) => n.id === id)?.label ?? id.replace(/_/g, " ");

async function OptionDetail({ params }: Pick<PageProps<"/trips/[tripId]/getaways/[optionId]">, "params">) {
  const { tripId, optionId } = await params;
  if (!z.uuid().safeParse(optionId).success) notFound();
  const user = await requireUser(`/trips/${tripId}/getaways/${optionId}`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  // Only options from the latest set are shown; older sets are superseded.
  const [set, selection] = await Promise.all([getLatestRecommendations(trip.id), getSelection(trip.id)]);
  const option = set?.options.find((o) => o.id === optionId);
  if (!set || !option || !option.content) notFound();
  const c = option.content;
  const sources = set.sources;
  const selected = selection?.optionId === option.id;

  return (
    <article className="flex flex-col gap-12">
      <Link
        href={`/trips/${trip.id}/getaways`}
        className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> All options
      </Link>

      <header className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <div className="flex flex-wrap gap-2">
            {option.verdict === "rejected" ? <Pill tone="terracotta">Set aside by checks</Pill> : null}
            {selected ? <Pill tone="ocean">Selected to develop</Pill> : null}
          </div>
          <p className="mt-4 text-sm text-ink-muted">
            {option.destination} · {option.region}
          </p>
          <h2 className="mt-1 font-display text-4xl font-medium tracking-tight">{option.title}</h2>
          <p className="mt-4 max-w-2xl leading-relaxed text-ink-muted">{c.summary}</p>
          {set.researchMode === "none" ? (
            <div className="mt-6 max-w-2xl">
              <AiSuggestionsNotice what="details" />
            </div>
          ) : null}
        </div>
        <div className="rounded-[1.5rem] border border-line bg-white/50 p-6">
          <PerPerson cents={option.perPersonCents} completeness={option.costCompleteness} />
          <div className="mt-4">
            <BudgetFitPill fit={option.budgetFit} />
            <p className="mt-2 text-xs text-ink-muted">{BUDGET_FIT_COPY[option.budgetFit].detail}</p>
          </div>
          {trip.role === "organizer" && option.verdict === "recommended" ? (
            <div className="mt-6">
              <SelectOptionButton tripId={trip.id} optionId={option.id} selected={selected} />
              <p className="mt-2 text-xs text-ink-faint">
                Choosing an option lets you build its itinerary. It isn’t the group’s approval.
              </p>
            </div>
          ) : null}
        </div>
      </header>

      <StaleNotice reasons={set.staleReasons} what="options" />

      <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-10">
          <section>
            <Eyebrow>Why it fits</Eyebrow>
            <ul className="mt-3 list-disc pl-5 text-ink-muted">
              {c.whyItFits.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </section>

          <section>
            <Eyebrow>Experiences</Eyebrow>
            <ul className="mt-3 flex flex-col gap-3">
              {c.experiences.map((e) => (
                <li key={e.name}>
                  <span className="font-medium text-ink">{e.name}</span>
                  <Refs refs={e.sourceRefs} sources={sources} />
                  <span className="block text-sm text-ink-muted">{e.detail}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="grid gap-6 sm:grid-cols-2">
            <div>
              <Eyebrow>Getting there</Eyebrow>
              <p className="mt-3 font-medium text-ink">
                {labelOf(TRANSPORT_MODES, c.transport.mode)}, about {c.transport.oneWayHoursMin}–
                {c.transport.oneWayHoursMax} hrs each way
                <Refs refs={c.transport.sourceRefs} sources={sources} />
              </p>
              <p className="mt-1 text-sm text-ink-muted">{c.transport.detail}</p>
            </div>
            <div>
              <Eyebrow>Where to stay</Eyebrow>
              <p className="mt-3 font-medium text-ink">
                {labelOf(STAY_TYPES, c.stay.type)}, {c.nights} {c.nights === 1 ? "night" : "nights"}
                <Refs refs={c.stay.sourceRefs} sources={sources} />
              </p>
              <p className="mt-1 text-sm text-ink-muted">{c.stay.detail}</p>
            </div>
          </section>

          <section>
            <Eyebrow>When</Eyebrow>
            <p className="mt-3 text-ink">
              {c.dates.start && c.dates.end
                ? `${formatCalendarDate(c.dates.start)} – ${formatCalendarDate(c.dates.end)}`
                : "Dates not set yet"}
            </p>
            {c.dates.assumption ? <p className="mt-1 text-sm text-ink-muted">{c.dates.assumption}</p> : null}
          </section>

          {c.needsAddressed.length > 0 ? (
            <section>
              <Eyebrow>Group needs</Eyebrow>
              <ul className="mt-3 flex flex-col gap-2 text-sm">
                {c.needsAddressed.map((n) => (
                  <li key={n.need}>
                    <span className="font-medium text-ink">{needLabel(n.need)}:</span>{" "}
                    <span className="text-ink-muted">{n.how}</span>
                    <Refs refs={n.sourceRefs} sources={sources} />
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-ink-faint">Planned for, but confirm details directly before booking.</p>
            </section>
          ) : null}

          <section>
            <Eyebrow>Estimated costs</Eyebrow>
            <div className="mt-3">
              <CostTable lines={option.costs} participants={set.participantCount} sources={sources} />
            </div>
          </section>
        </div>

        <aside className="flex flex-col gap-10">
          <section>
            <Eyebrow>TripSync’s checks</Eyebrow>
            <div className="mt-2">
              <ChecksList checks={option.checks} />
            </div>
          </section>
          {c.tradeoffs.length > 0 ? (
            <section>
              <Eyebrow>Tradeoffs</Eyebrow>
              <ul className="mt-3 list-disc pl-5 text-sm text-ink-muted">
                {c.tradeoffs.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </section>
          ) : null}
          <section>
            <Eyebrow>Not ideal if</Eyebrow>
            <ul className="mt-3 list-disc pl-5 text-sm text-ink-muted">
              {c.notIdealIf.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
          {c.unresolved.length > 0 ? (
            <section>
              <Eyebrow>Still to figure out</Eyebrow>
              <ul className="mt-3 list-disc pl-5 text-sm text-ink-muted">
                {c.unresolved.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </section>
          ) : null}
          <section>
            <Eyebrow>Sources</Eyebrow>
            <div className="mt-3">
              <SourcesList sources={sources} />
            </div>
          </section>
        </aside>
      </div>
    </article>
  );
}
