import type { ItineraryOutcome, RecommendationOutcome } from "@/ai/pipeline";
import type { AiOption } from "@/domain/planning/ai-schemas";
import { toGroupView, type GroupConstraints } from "@/domain/planning/constraints";
import type { CostLine, CostSummary } from "@/domain/planning/costs";
import type { Readiness } from "@/domain/planning/readiness";

/**
 * Builds what gets persisted. Everything here is visible to every trip
 * member, so it contains only group-safe data: validated plan content,
 * real source references, costs, and check outcomes. Never individual
 * budgets, notes or anything tied to a specific traveler.
 */

/** Keeps only references to sources that were actually retrieved. */
export const keepRefs = (refs: number[], sourceCount: number) =>
  [...new Set(refs.filter((r) => Number.isInteger(r) && r >= 1 && r <= sourceCount))];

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

/** The option with every source reference cleaned. Stored so itineraries can build on it. */
export function cleanOption(option: AiOption, sourceCount: number): AiOption {
  const k = (refs: number[]) => keepRefs(refs, sourceCount);
  return {
    ...option,
    experiences: option.experiences.map((e) => ({ ...e, sourceRefs: k(e.sourceRefs) })),
    transport: { ...option.transport, sourceRefs: k(option.transport.sourceRefs) },
    stay: { ...option.stay, sourceRefs: k(option.stay.sourceRefs) },
    costs: option.costs.map((c) => ({ ...c, sourceRefs: k(c.sourceRefs) })),
    needsAddressed: option.needsAddressed.map((n) => ({ ...n, sourceRefs: k(n.sourceRefs) })),
    sourceRefs: k(option.sourceRefs),
  };
}

export function buildRecommendationPayload(outcome: RecommendationOutcome, gc: GroupConstraints, readiness: Readiness) {
  const n = outcome.sources.length;
  // Recommended options first, then rejected ones (kept for transparency).
  const ordered = [...outcome.options].sort(
    (a, b) => Number(a.validation.verdict === "rejected") - Number(b.validation.verdict === "rejected"),
  );
  return {
    summary: {
      assumptions: outcome.assumptions,
      aiBlockers: outcome.aiBlockers,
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
      title: option.title,
      destination: option.destination,
      region: option.region,
      content: { ...cleanOption(option, n), duplicate },
      validation: {
        checks: validation.checks,
        invalidSourceRefs: validation.integrity.invalidRefs,
        cost: costSummary(validation.cost),
      },
      per_person_cents: validation.cost.perPersonCents > 0 ? validation.cost.perPersonCents : null,
      cost_completeness: validation.cost.completeness,
      budget_fit: validation.budgetFit,
      costs: costRows(validation.costLines),
    })),
  };
}

export function buildItineraryPayload(outcome: ItineraryOutcome) {
  const n = outcome.sources.length;
  const { itinerary, validation } = outcome;
  return {
    status: validation.valid ? "valid" : "needs_review",
    overview: {
      title: itinerary.title,
      overview: itinerary.overview,
      mealPlan: itinerary.mealPlan,
      verificationNeeded: itinerary.verificationNeeded,
      days: itinerary.days.map((d) => ({ day: d.day, date: d.date, theme: d.theme })),
      repaired: outcome.repaired,
    },
    validation: {
      checks: validation.checks,
      invalidSourceRefs: validation.integrity.invalidRefs,
      cost: costSummary(validation.cost),
    },
    per_person_cents: validation.cost.perPersonCents > 0 ? validation.cost.perPersonCents : null,
    cost_completeness: validation.cost.completeness,
    budget_fit: validation.budgetFit,
    items: itinerary.days.flatMap((d) =>
      d.items.map((item, i) => ({
        day: d.day,
        date: d.date,
        position: i + 1,
        slot: item.slot,
        kind: item.kind,
        title: item.title,
        details: item.details,
        duration_minutes: item.durationMinutes,
        optional: item.optional,
        source_refs: keepRefs(item.sourceRefs, n),
      })),
    ),
    costs: costRows(validation.costLines),
    sources: outcome.sources.map((s) => ({ ref: s.ref, kind: s.kind, title: s.title, url: s.url })),
  };
}
