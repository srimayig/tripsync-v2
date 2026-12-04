import { describe, expect, it } from "vitest";
import { nonNegotiableCandidates } from "@/domain/checkin/schema";
import { aiItinerary, aiOption, aiRecommendations } from "./ai-schemas";
import { buildGroupConstraints, toAiBrief, toGroupView } from "./constraints";
import {
  budgetFit,
  roundEstimate,
  shareOf,
  summarizeCosts,
  type CostLine,
} from "./costs";
import { nearDuplicateIndexes } from "./distinct";
import { parseRevision, snapshotRevision, staleReasons } from "./freshness";
import { groupReadiness, partialPlanningNotice, participationSummary } from "./readiness";
import { dayLoad, evidenceContext, toCostLines, validateItinerary, validateOption } from "./validate";
import { SOURCES } from "@/test/mock-provider";
import { OPEN_TRIP, TAHOE_TRIP, form, itinerary, option, participant } from "@/test/planning-fixtures";
import { deriveStage } from "@/domain/trip/stage";

const line = (o: Partial<CostLine> = {}): CostLine => ({
  category: "lodging",
  label: "Cabin",
  allocation: "shared",
  amountCents: 60_000,
  evidence: "estimated",
  sourceRefs: [],
  ...o,
});

describe("group readiness", () => {
  it("is not ready when 2 of 4 expected travelers have joined and checked in (regression)", () => {
    const r = groupReadiness({ expected: 4, joined: 2, submitted: 2 });
    expect(r).toMatchObject({ notJoined: 2, incomplete: 0, everyoneIn: false, canPlan: true, requiresPartialConfirmation: true });
    expect(deriveStage({ status: "gathering", memberCount: 2, submittedCount: 2, expectedGroupSize: 4 })).toBe("inviting");
    expect(participationSummary(r)).toBe("2 of 4 travelers have checked in. 2 people haven’t joined yet.");
  });

  it("separates joined-but-incomplete from not joined", () => {
    const r = groupReadiness({ expected: 5, joined: 4, submitted: 2 });
    expect(r).toMatchObject({ incomplete: 2, notJoined: 1, everyoneIn: false });
    expect(participationSummary(r)).toContain("2 people have joined but not finished");
    expect(partialPlanningNotice(r)).toMatch(/based on the 2 travelers.*other 3 people/);
    expect(deriveStage({ status: "gathering", memberCount: 4, submittedCount: 2, expectedGroupSize: 5 })).toBe("inviting");
    expect(deriveStage({ status: "gathering", memberCount: 5, submittedCount: 4, expectedGroupSize: 5 })).toBe("checking_in");
  });

  it("is ready only when everyone expected has joined and checked in", () => {
    const r = groupReadiness({ expected: 3, joined: 3, submitted: 3 });
    expect(r).toMatchObject({ everyoneIn: true, requiresPartialConfirmation: false });
    expect(deriveStage({ status: "gathering", memberCount: 3, submittedCount: 3, expectedGroupSize: 3 })).toBe("ready_to_plan");
    expect(deriveStage({ status: "gathering", memberCount: 1, submittedCount: 1, expectedGroupSize: null })).toBe("inviting");
  });

  it("can't plan with no check-ins", () => {
    expect(groupReadiness({ expected: null, joined: 3, submitted: 0 }).canPlan).toBe(false);
  });
});

describe("budget semantics in the check-in", () => {
  it("offers the budget as a locked non-negotiable only when it is a hard limit", () => {
    const ids = (f: ReturnType<typeof form>) => nonNegotiableCandidates(f).map((c) => c.id);
    expect(ids(form({ budgetIsHard: true }))).toContain("budget");
    expect(nonNegotiableCandidates(form({ budgetIsHard: true })).find((c) => c.id === "budget")?.locked).toBe(true);
    expect(ids(form({ budgetIsHard: false }))).not.toContain("budget");
  });
});

describe("costs", () => {
  it("splits shared costs across the actual participants, rounding up", () => {
    expect(shareOf(10_000, 3)).toBe(3_334);
    const s = summarizeCosts(
      [line(), line({ category: "transport", label: "Gas", amountCents: 12_000 }), line({ category: "food", label: "Food", allocation: "per_person", amountCents: 6_000 })],
      3,
    );
    expect(s.perPersonCents).toBe(20_000 + 4_000 + 6_000);
    expect(s.groupTotalCents).toBe(60_000 + 12_000 + 18_000);
    expect(s.completeness).toBe("complete");
  });

  it("drops repeated lines instead of double counting", () => {
    const s = summarizeCosts([line(), line({ label: "cabin " }), line({ category: "transport", label: "Gas" }), line({ category: "food", label: "Food" })], 2);
    expect(s.duplicates).toHaveLength(1);
    expect(s.byCategory.lodging.perPersonCents).toBe(30_000);
  });

  it("is partial when a material category is missing or unknown", () => {
    const s = summarizeCosts([line(), line({ category: "food", label: "Food", amountCents: null, evidence: "unknown" })], 2);
    expect(s.completeness).toBe("partial");
    expect(s.missingCategories).toEqual(["transport", "food"]);
  });

  it("never calls a plan affordable while material costs are unknown", () => {
    const partial = summarizeCosts([line({ amountCents: 1_000 })], 1);
    expect(budgetFit(partial, { hardCeilingCents: 100_000, softTargetCents: null })).toBe("unknown");
    // ...but known costs alone over a hard limit are a violation.
    const over = summarizeCosts([line({ amountCents: 200_000 })], 1);
    expect(budgetFit(over, { hardCeilingCents: 100_000, softTargetCents: null })).toBe("over_hard");
  });

  it("treats a soft budget as a target with a bounded stretch", () => {
    const at = (cents: number) =>
      budgetFit(
        summarizeCosts(
          [line({ amountCents: cents, allocation: "per_person" }), line({ category: "transport", label: "T", amountCents: 0 }), line({ category: "food", label: "F", amountCents: 0 })],
          1,
        ),
        { hardCeilingCents: null, softTargetCents: 40_000 },
      );
    expect(at(40_000)).toBe("fits");
    expect(at(48_000)).toBe("stretch");
    expect(at(48_100)).toBe("over_preferred");
  });

  it("rounds estimates for display instead of showing false precision", () => {
    expect(roundEstimate(8_732)).toBe(8_500);
    expect(roundEstimate(43_210)).toBe(43_000);
    expect(roundEstimate(123_456)).toBe(125_000);
  });
});

describe("group constraints", () => {
  it("uses the lowest hard ceiling and caps the soft target at it", () => {
    const gc = buildGroupConstraints(OPEN_TRIP, [
      participant({ budgetDollars: 300, budgetIsHard: true }),
      participant({ budgetDollars: 500, budgetIsHard: false }),
      participant({ budgetDollars: 250, budgetIsHard: false }),
    ]);
    expect(gc.budget).toMatchObject({ hardCeilingCents: 30_000, softTargetCents: 25_000, hardCount: 1, softCount: 2 });
  });

  it("blocks before any AI call when non-negotiable dates don't overlap", () => {
    const gc = buildGroupConstraints(OPEN_TRIP, [
      participant({ startDate: "2027-03-01", endDate: "2027-03-04", nonNegotiables: ["dates"] }),
      participant({ startDate: "2027-03-10", endDate: "2027-03-14", nonNegotiables: ["dates"] }),
    ]);
    expect(gc.blockers.map((b) => b.id)).toContain("dates");
    expect(gc.blockers[0].resolutions.length).toBeGreaterThan(0);
  });

  it("blocks when hard transport limits don't overlap", () => {
    const gc = buildGroupConstraints(OPEN_TRIP, [
      participant({ transportModes: ["drive"], nonNegotiables: ["transport_modes"] }),
      participant({ transportModes: ["fly"], driverRole: null, nonNegotiables: ["transport_modes"] }),
    ]);
    expect(gc.blockers.map((b) => b.id)).toContain("transport");
  });

  it("blocks when only driving works and nobody can drive", () => {
    const gc = buildGroupConstraints(OPEN_TRIP, [
      participant({ transportModes: ["drive"], driverRole: "passenger" }),
      participant({ transportModes: ["drive"], driverRole: "passenger" }),
    ]);
    expect(gc.blockers.map((b) => b.id)).toContain("drivers");
  });

  it("handles flexible and missing dates without inventing a window", () => {
    const gc = buildGroupConstraints(OPEN_TRIP, [
      participant({ dateFlexibility: "unsure", startDate: "", endDate: "" }),
      participant({ dateFlexibility: "unsure", startDate: "", endDate: "" }),
    ]);
    expect(gc.dates).toMatchObject({ window: null, hardWindow: null, undecidedCount: 2 });
    expect(gc.blockers).toEqual([]);
  });

  it("keeps the fixed destination and whether alternatives are allowed", () => {
    const set = buildGroupConstraints(TAHOE_TRIP, [participant({ openToAlternatives: false })]);
    expect(set.destination).toMatchObject({ fixed: "Lake Tahoe", alternativesAllowed: false });
  });

  it("sends the AI an anonymous, minimal brief", () => {
    const gc = buildGroupConstraints(OPEN_TRIP, [
      participant({ dietaryNotes: "Severe peanut allergy, carry EpiPen", dietary: ["nut_allergy"], budgetDollars: 333, budgetIsHard: true }),
      participant({ accessibilityNotes: "Knee surgery last month", accessibility: ["limited_walking"] }),
    ]);
    const brief = JSON.stringify(toAiBrief(gc));
    expect(brief).not.toMatch(/EpiPen|Knee surgery|@|user|email|name/i);
    expect(toAiBrief(gc).hardRequirements.maxBudgetPerPersonUsd).toBe(333);
    expect(toAiBrief(gc).preferences.targetBudgetPerPersonUsd).toBe(333);
    expect(toAiBrief(gc).hardRequirements.mustAccommodate.dietary.length).toBe(1);
  });

  it("shows members no budgets, notes or counts of needs", () => {
    const gc = buildGroupConstraints(OPEN_TRIP, [
      participant({ budgetDollars: 333, budgetIsHard: true, dietary: ["vegan"], dietaryNotes: "secret" }),
      participant({ budgetDollars: 777 }),
    ]);
    const view = JSON.stringify(toGroupView(gc));
    expect(view).not.toMatch(/333|777|33300|77700|secret|Berkeley/);
    expect(toGroupView(gc).hasHardBudgets).toBe(true);
  });
});

describe("option validation", () => {
  const gc = buildGroupConstraints(OPEN_TRIP, [participant({ budgetDollars: 600 }), participant({ budgetDollars: 600 })]);

  it("recommends an option that meets every hard constraint", () => {
    const v = validateOption(option(), gc, SOURCES);
    expect(v.verdict).toBe("recommended");
    expect(v.cost.perPersonCents).toBe(6_000 + 30_000 + 6_000);
    expect(v.budgetFit).toBe("fits");
  });

  it("rejects an option over a traveler's hard budget", () => {
    const tight = buildGroupConstraints(OPEN_TRIP, [participant({ budgetDollars: 300, budgetIsHard: true }), participant()]);
    const v = validateOption(option(), tight, SOURCES);
    expect(v.budgetFit).toBe("over_hard");
    expect(v.verdict).toBe("rejected");
  });

  it("rejects a transport mode someone ruled out, and a place on the avoid list", () => {
    const strict = buildGroupConstraints(OPEN_TRIP, [
      participant({ transportModes: ["transit"], driverRole: null, nonNegotiables: ["transport_modes"], avoid: "Tahoe" }),
    ]);
    const v = validateOption(option(), strict, SOURCES);
    expect(v.checks.filter((c) => c.status === "violated").map((c) => c.id).sort()).toEqual(["exclusions", "transport"]);
  });

  it("rejects options outside a fixed destination the group is set on", () => {
    const fixed = buildGroupConstraints({ destinationMode: "known", destination: "Yosemite" }, [participant({ openToAlternatives: false })]);
    expect(validateOption(option(), fixed, SOURCES).verdict).toBe("rejected");
  });

  it("never marks travel time or needs as validated on the model's word", () => {
    const needs = buildGroupConstraints(OPEN_TRIP, [participant({ dietary: ["vegan"] })]);
    const v = validateOption(option({ needsAddressed: [{ need: "vegan", how: "Vegan cafes nearby", sourceRefs: [] }] }), needs, SOURCES);
    expect(v.checks.find((c) => c.id === "travel_time")?.status).not.toBe("validated");
    expect(v.checks.find((c) => c.id === "need:vegan")?.status).toBe("planned");
  });

  it("drops fabricated source references and downgrades unsupported evidence", () => {
    const v = validateOption(
      option({
        costs: [{ category: "lodging", label: "Cabin", allocation: "shared", amountUsd: 600, evidence: "source_supported", sourceRefs: [9], note: "" }],
      }),
      gc,
      SOURCES,
    );
    expect(v.integrity.invalidRefs).toBeGreaterThan(0);
    expect(v.costLines[0]).toMatchObject({ evidence: "estimated", sourceRefs: [] });
  });

  it("treats a cost with no amount as unknown, whatever the model claimed", () => {
    const lines = toCostLines(
      [{ category: "food", label: "Food", allocation: "per_person", amountUsd: null, evidence: "estimated", sourceRefs: [], note: "" }],
      evidenceContext([]),
    );
    expect(lines[0]).toMatchObject({ amountCents: null, evidence: "unknown" });
  });

  it("flags near-duplicate options", () => {
    expect([...nearDuplicateIndexes([option(), option({ title: "Another Tahoe cabin" }), option({ destination: "Mendocino", stay: { type: "hotel", detail: "", sourceRefs: [] } })])]).toEqual([1]);
  });
});

describe("itinerary validation", () => {
  const gc = buildGroupConstraints(OPEN_TRIP, [participant({ pace: "relaxed" })]);
  const ctx = { nights: 2, start: "2027-03-06", sources: SOURCES };

  it("accepts a well-formed, well-paced itinerary", () => {
    const v = validateItinerary(itinerary(), gc, ctx);
    expect(v.checks.filter((c) => c.status === "violated")).toEqual([]);
    expect(v.valid).toBe(true);
  });

  it("flags overpacked days and wrong structure as repairable", () => {
    const base = itinerary();
    const extra = { slot: "evening" as const, kind: "activity" as const, title: "Bar crawl", details: "", startTime: null, durationMinutes: 120, optional: false, bookAhead: false, sourceRefs: [] };
    const packed = { ...base, days: [base.days[0], { ...base.days[1], items: [...base.days[1].items, extra] }] };
    const v = validateItinerary(packed, gc, ctx);
    expect(v.valid).toBe(false);
    expect(v.repairable.join(" ")).toMatch(/exactly 3 days/);
    expect(v.repairable.join(" ")).toMatch(/too full/);
  });

  it("doesn't count an 8-hour overnight stay or free time as scheduled hours", () => {
    const base = itinerary();
    const withNights = {
      ...base,
      days: base.days.map((d) => ({
        ...d,
        items: [
          ...d.items.map((i) => (i.kind === "stay" ? { ...i, durationMinutes: 480 } : i)),
          ...(d.day === 2 ? [{ slot: "afternoon" as const, kind: "free_time" as const, title: "Downtime at the cabin", details: "", startTime: null, durationMinutes: 180, optional: false, bookAhead: false, sourceRefs: [] }] : []),
        ],
      })),
    };
    // Day 2: 300 scheduled minutes, plus a 480-minute night and 180 minutes of downtime.
    const v = validateItinerary(withNights, gc, ctx);
    expect(v.checks.find((c) => c.id === "pace")?.status).toBe("validated");
    expect(v.valid).toBe(true);
  });

  it("still fails a genuinely overscheduled day", () => {
    const base = itinerary();
    const long = (kind: "travel" | "meal", durationMinutes: number) => ({ slot: "evening" as const, kind, title: `Long ${kind}`, details: "", startTime: null, durationMinutes, optional: false, bookAhead: false, sourceRefs: [1] });
    const overfull = {
      ...base,
      days: base.days.map((d) => (d.day === 2 ? { ...d, items: [...d.items, long("travel", 400), long("meal", 120)] } : d)),
    };
    // Day 2: 300 + 400 + 120 = 820 scheduled minutes, over 13 hours, with only 2 activities.
    const v = validateItinerary(overfull, gc, ctx);
    expect(v.checks.find((c) => c.id === "pace")?.status).toBe("violated");
    expect(v.repairable.join(" ")).toMatch(/Day 2 is too full/);
  });

  it("counts travel, meals and activities toward scheduled minutes, but not stays, free time or optional items", () => {
    const i = (kind: string, durationMinutes: number | null, optional = false) => ({ kind, durationMinutes, optional });
    expect(dayLoad([i("travel", 100), i("meal", 60), i("activity", 90), i("stay", 480), i("free_time", 240), i("activity", 120, true), i("meal", null)])).toEqual({
      activities: 1,
      minutes: 250,
    });
  });

  it("requires dates to run consecutively from the start", () => {
    const base = itinerary();
    const shifted = { ...base, days: base.days.map((d) => ({ ...d, date: d.day === 3 ? "2027-03-10" : d.date })) };
    expect(validateItinerary(shifted, gc, ctx).checks.find((c) => c.id === "dates")?.status).toBe("violated");
  });
});

describe("freshness", () => {
  const then = { memberCount: 3, submittedCount: 2, lastSubmittedAt: "2027-01-01T00:00:00.000Z" };

  it("round-trips revisions", () => {
    expect(parseRevision(snapshotRevision(then))).toEqual(then);
    expect(parseRevision(snapshotRevision({ ...then, lastSubmittedAt: null }))).toEqual({ ...then, lastSubmittedAt: null });
  });

  it("explains why a plan is stale", () => {
    expect(staleReasons(then, then)).toEqual([]);
    expect(staleReasons(then, { ...then, memberCount: 4 })).toEqual(["1 traveler has joined since this was generated."]);
    expect(staleReasons(then, { ...then, submittedCount: 3, lastSubmittedAt: "2027-01-02T00:00:00.000Z" })[0]).toMatch(/1 new check-in/);
    expect(staleReasons(then, { ...then, lastSubmittedAt: "2027-01-02T00:00:00.000Z" })).toEqual([
      "A traveler updated their check-in since this was generated.",
    ]);
  });
});

describe("AI schemas", () => {
  it("accept the fixtures and reject out-of-contract output", () => {
    expect(aiOption.safeParse(option()).success).toBe(true);
    expect(aiItinerary.safeParse(itinerary()).success).toBe(true);
    expect(aiRecommendations.safeParse({ options: [option(), option(), option(), option()], blockers: [], assumptions: [] }).success).toBe(false);
    expect(aiOption.safeParse(option({ costs: [{ ...option().costs[0], evidence: "verified" as never }] })).success).toBe(false);
    expect(aiOption.safeParse(option({ costs: [{ ...option().costs[0], amountUsd: 12.5 }] })).success).toBe(false);
  });
});
