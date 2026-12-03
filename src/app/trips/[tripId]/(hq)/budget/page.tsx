import { Receipt } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BudgetFitPill, CostTable, PerPerson, StaleNotice, approx } from "@/components/planning/parts";
import { EmptyState } from "@/components/trip-hq/empty-state";
import { Eyebrow } from "@/components/ui/primitives";
import { BUDGET_FIT_COPY, COST_CATEGORIES, COST_CATEGORY_LABEL, EVIDENCE_LABEL, summarizeCosts } from "@/domain/planning/costs";
import { requireUser } from "@/server/auth";
import { getLatestItinerary } from "@/server/planning/queries";
import { getTripForMember } from "@/server/trips";

export const metadata: Metadata = { title: "Budget" };

export default function BudgetPage({ params }: PageProps<"/trips/[tripId]/budget">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-[1.5rem] bg-sand" />}>
      <Budget params={params} />
    </Suspense>
  );
}

async function Budget({ params }: Pick<PageProps<"/trips/[tripId]/budget">, "params">) {
  const { tripId } = await params;
  const user = await requireUser(`/trips/${tripId}/budget`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  const itinerary = await getLatestItinerary(trip.id);

  if (!itinerary) {
    return (
      <EmptyState
        icon={Receipt}
        title="No costs yet, and no guesses"
        body="The budget fills in from the itinerary. Every line says how much it can be trusted: an estimate, an estimate backed by a source, or unknown. Totals are calculated by code, never by AI."
        unlocks={[
          "All-in cost per person, broken down",
          "Shared costs split across the group",
          "Private affordability checks against each traveler’s limit",
        ]}
        action={{ href: `/trips/${trip.id}/itinerary`, label: "Go to the itinerary" }}
      />
    );
  }

  const summary = summarizeCosts(itinerary.costs, itinerary.participantCount);
  const evidenceCounts = itinerary.costs.reduce<Record<string, number>>((acc, l) => {
    acc[l.evidence] = (acc[l.evidence] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="flex flex-col gap-10">
      <section className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <Eyebrow>Budget</Eyebrow>
          <h2 className="mt-3 font-display text-3xl font-medium tracking-tight">{itinerary.title}</h2>
          <p className="mt-3 max-w-xl text-ink-muted">
            Estimated costs for {itinerary.participantCount}{" "}
            {itinerary.participantCount === 1 ? "traveler" : "travelers"}, from itinerary version {itinerary.version}.
            Shared costs are split evenly. None of this is a live price or a booking.
          </p>
        </div>
        <div className="rounded-[1.5rem] border border-line bg-white/50 p-6">
          <PerPerson cents={itinerary.perPersonCents} completeness={itinerary.costCompleteness} />
          <div className="mt-4">
            <BudgetFitPill fit={itinerary.budgetFit} />
            <p className="mt-2 text-xs text-ink-muted">{BUDGET_FIT_COPY[itinerary.budgetFit].detail}</p>
          </div>
          <p className="mt-4 text-xs text-ink-faint">
            Group total {approx(summary.groupTotalCents)} ·{" "}
            {Object.entries(evidenceCounts)
              .map(([e, n]) => `${n} ${EVIDENCE_LABEL[e as keyof typeof EVIDENCE_LABEL].toLowerCase()}`)
              .join(", ")}
          </p>
        </div>
      </section>

      <StaleNotice reasons={itinerary.staleReasons} what="costs" />

      <section aria-label="By category" className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {COST_CATEGORIES.filter((c) => summary.byCategory[c].lines > 0).map((c) => {
          const t = summary.byCategory[c];
          return (
            <div key={c} className="rounded-2xl border border-line p-4">
              <p className="text-xs text-ink-faint">{COST_CATEGORY_LABEL[c]}</p>
              <p className="mt-1 font-medium">
                {t.unknown && t.perPersonCents === 0 ? "Unknown" : approx(t.perPersonCents)}
                {t.unknown && t.perPersonCents > 0 ? <span className="text-xs text-terracotta-ink"> + unknown</span> : null}
              </p>
            </div>
          );
        })}
      </section>

      <section>
        <Eyebrow>Every line</Eyebrow>
        <div className="mt-3">
          <CostTable lines={itinerary.costs} participants={itinerary.participantCount} sources={itinerary.sources} />
        </div>
      </section>
    </div>
  );
}
