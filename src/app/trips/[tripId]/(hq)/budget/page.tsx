import { Receipt } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BudgetFitPill, CostTable, PerPerson, StaleNotice, WithheldNotice, approx } from "@/components/planning/parts";
import { EmptyState } from "@/components/trip-hq/empty-state";
import { Eyebrow } from "@/components/ui/primitives";
import {
  BUDGET_FIT_COPY,
  COST_CATEGORY_LABEL,
  EVIDENCE_LEVELS,
  compareCategories,
  costTable,
  evidenceCount,
  formatChange,
  summarizeCosts,
} from "@/domain/planning/costs";
import { formatUsd } from "@/domain/money";
import { requireUser } from "@/server/auth";
import { getLatestItinerary, getOptionCosts, getWithheldPlanning } from "@/server/planning/queries";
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
  const [itinerary, withheld] = await Promise.all([getLatestItinerary(trip.id), getWithheldPlanning(trip.id)]);

  if (!itinerary) {
    return (
      <div className="flex flex-col gap-6">
      {withheld.itinerary ? <WithheldNotice what="itinerary costs" canRegenerate={trip.role === "organizer"} /> : null}
      <EmptyState
        icon={Receipt}
        title="No costs yet, and no guesses"
        body="The budget fills in from the itinerary. Every line says how much it can be trusted: an indicative estimate, an estimate backed by a source, or unknown. Totals are calculated by code, never by AI."
        unlocks={[
          "All-in cost per person, broken down",
          "Shared costs split across the group",
          "Private affordability checks against each traveler’s limit",
        ]}
        action={{ href: `/trips/${trip.id}/itinerary`, label: "Go to the itinerary" }}
      />
      </div>
    );
  }

  const summary = summarizeCosts(itinerary.costs, itinerary.participantCount);
  const evidenceSummary = EVIDENCE_LEVELS.map((e) => [e, itinerary.costs.filter((l) => l.evidence === e).length] as const)
    .filter(([, n]) => n > 0)
    .map(([e, n]) => evidenceCount(e, n))
    .join(", ");
  const estimate = await getOptionCosts(itinerary.optionId);
  const changes = estimate.length > 0 ? compareCategories(estimate, itinerary.costs, itinerary.participantCount) : [];
  const changed = changes.filter((c) => c.change !== 0);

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
            {evidenceSummary}
          </p>
        </div>
      </section>

      <StaleNotice reasons={itinerary.staleReasons} what="costs" />

      <section aria-label="By category" className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {/* Same whole-dollar figures as the rows below, so cards, rows and total agree. */}
        {costTable(itinerary.costs, itinerary.participantCount).byCategory.map((c) => (
          <div key={c.category} className="rounded-2xl border border-line p-4">
            <p className="text-xs text-ink-faint">{COST_CATEGORY_LABEL[c.category]}</p>
            <p className="mt-1 font-medium">
              {c.unknown && c.perPersonDollars === 0 ? "Unknown" : formatUsd(c.perPersonDollars * 100)}
              {c.unknown && c.perPersonDollars > 0 ? <span className="text-xs text-terracotta-ink"> + unknown</span> : null}
            </p>
          </div>
        ))}
      </section>

      {estimate.length > 0 && changed.length === 0 ? (
        <p className="text-sm text-ink-muted">
          The itinerary’s costs match the getaway estimate in every category.
        </p>
      ) : null}

      {changed.length > 0 ? (
        <section>
          <Eyebrow>Compared with the getaway estimate</Eyebrow>
          <p className="mt-2 max-w-xl text-sm text-ink-muted">
            The itinerary prices specific places, so it can differ from the first estimate. Per person, by category,
            calculated by TripSync:
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full max-w-xl text-left text-sm">
              <caption className="sr-only">Cost changes by category since the getaway estimate</caption>
              <thead className="text-xs tracking-wide text-ink-faint uppercase">
                <tr>
                  <th scope="col" className="py-2 pr-4 font-medium">Category</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Getaway</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Itinerary</th>
                  <th scope="col" className="py-2 text-right font-medium">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {changed.map((c) => (
                  <tr key={c.category}>
                    <td className="py-2 pr-4">{COST_CATEGORY_LABEL[c.category]}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{c.before === null ? "Not priced" : formatUsd(c.before * 100)}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{c.after === null ? "Not priced" : formatUsd(c.after * 100)}</td>
                    <td className="py-2 text-right tabular-nums">
                      {formatChange(c.change)}
                      {c.uncertain ? <span className="block text-xs text-terracotta-ink">includes unknown costs</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section>
        <Eyebrow>Every line</Eyebrow>
        <div className="mt-3">
          <CostTable lines={itinerary.costs} participants={itinerary.participantCount} sources={itinerary.sources} />
        </div>
      </section>
    </div>
  );
}
