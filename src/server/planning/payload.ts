import type { ItineraryOutcome, RecommendationOutcome } from "@/ai/pipeline";
import { toGroupView, type GroupConstraints } from "@/domain/planning/constraints";
import type { CostLine, CostSummary } from "@/domain/planning/costs";
import { RESOLUTION_KEYS, redactDeep, type PrivacyContext } from "@/domain/planning/privacy";
import type { Readiness } from "@/domain/planning/readiness";
import { logisticsOf, withStartTime } from "@/domain/planning/logistics";

/**
 * Builds what gets persisted. Everything here is visible to every trip
 * member, so it contains only group-safe data: validated plan content,
 * real source references, costs, and check outcomes. Never individual
 * budgets, notes or anything tied to a specific traveler.
 *
 * AI free text is passed through the privacy boundary (privacy.ts) before
 * it's stored: sentences that disclose a private budget are replaced.
 * Source titles/links are provider attribution and stored unmodified.
 */

function costRows(lines: CostLine[]) {
  return lines.map((l) => ({
    category: l.category,
    label: l.label,
    allocation: l.allocation,
    amount_cents: l.amountCents,
    evidence: l.evidence,
    source_refs: l.sourceRefs,
    note: l.note ?? null,
  }));
}

function costSummary(cost: CostSummary) {
  return {
    participants: cost.participants,
    groupTotalCents: cost.groupTotalCents,
    byCategory: cost.byCategory,
    missingCategories: cost.missingCategories,
    unknownCount: cost.unknownLines.length,
    duplicatesDropped: cost.duplicates.length,
    weakestEvidence: cost.weakestEvidence,
  };
}

export function buildRecommendationPayload(
  outcome: RecommendationOutcome,
  gc: GroupConstraints,
  readiness: Readiness,
  privacy: PrivacyContext,
) {
  const r = <T,>(value: T) => redactDeep(value, privacy, RESOLUTION_KEYS);
  // Recommended options first, then rejected ones (kept for transparency).
  const ordered = [...outcome.options].sort(
    (a, b) => Number(a.validation.verdict === "rejected") - Number(b.validation.verdict === "rejected"),
  );
  return {
    summary: {
      // Where outside facts came from; only "none" may be shown to the group.
      researchMode: outcome.researchMode,
      assumptions: r(outcome.assumptions),
      aiBlockers: r(outcome.aiBlockers),
      searchEntryPoint: outcome.searchEntryPoint,
      searchQueries: outcome.queries,
      group: toGroupView(gc),
      participation: {
        expected: readiness.expected,
        joined: readiness.joined,
        submitted: readiness.submitted,
        everyoneIn: readiness.everyoneIn,
      },
    },
    sources: outcome.sources.map((s) => ({ ref: s.ref, kind: s.kind, title: s.title, url: s.url })),
    options: ordered.map(({ option, validation, duplicate }) => ({
      verdict: validation.verdict,
      title: r(option.title),
      destination: option.destination,
      region: option.region,
      content: { ...r(option), duplicate, researchMode: outcome.researchMode },
      validation: {
        checks: r(validation.checks),
        invalidSourceRefs: validation.integrity.invalidRefs,
        unsupportedSourceRefs: validation.integrity.unsupportedRefs,
        cost: costSummary(validation.cost),
      },
      per_person_cents: validation.cost.perPersonCents > 0 ? validation.cost.perPersonCents : null,
      cost_completeness: validation.cost.completeness,
      budget_fit: validation.budgetFit,
      costs: r(costRows(validation.costLines)),
    })),
  };
}

export function buildItineraryPayload(outcome: ItineraryOutcome, privacy: PrivacyContext) {
  const r = <T,>(value: T) => redactDeep(value, privacy);
  const { itinerary, validation } = outcome;
  return {
    status: validation.valid ? "valid" : "needs_review",
    overview: r({
      researchMode: outcome.researchMode,
      title: itinerary.title,
      overview: itinerary.overview,
      mealPlan: itinerary.mealPlan,
      needsAddressed: itinerary.needsAddressed,
      verificationNeeded: itinerary.verificationNeeded,
      days: itinerary.days.map((d) => ({ day: d.day, date: d.date, theme: d.theme })),
      logistics: logisticsOf(itinerary),
      repaired: outcome.repaired,
    }),
    validation: {
      checks: r(validation.checks),
      invalidSourceRefs: validation.integrity.invalidRefs,
      unsupportedSourceRefs: validation.integrity.unsupportedRefs,
      cost: costSummary(validation.cost),
    },
    per_person_cents: validation.cost.perPersonCents > 0 ? validation.cost.perPersonCents : null,
    cost_completeness: validation.cost.completeness,
    budget_fit: validation.budgetFit,
    items: r(itinerary.days.flatMap((d) =>
      d.items.map((item, i) => ({
        day: d.day,
        date: d.date,
        position: i + 1,
        slot: item.slot,
        kind: item.kind,
        title: item.title,
        details: withStartTime(item.details, item.startTime),
        duration_minutes: item.durationMinutes,
        optional: item.optional,
        source_refs: item.sourceRefs,
      })),
    )),
    costs: r(costRows(validation.costLines)),
    sources: outcome.sources.map((s) => ({ ref: s.ref, kind: s.kind, title: s.title, url: s.url })),
  };
}
