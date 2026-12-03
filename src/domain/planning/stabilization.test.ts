import { describe, expect, it } from "vitest";
import { googleGrounding } from "@/ai/research";
import { RESEARCH_SYSTEM, itinerarySynthesisPrompt, recommendationSynthesisPrompt } from "@/ai/prompts";
import { extractSources, normalizeSourceUrl, sourceList } from "@/ai/grounding";
import { estimateLines, runItineraryPipeline, runRecommendationPipeline } from "@/ai/pipeline";
import { buildItineraryPayload, buildRecommendationPayload } from "@/server/planning/payload";
import { MockProvider, SOURCES } from "@/test/mock-provider";
import { OPEN_TRIP, itinerary, option, participant } from "@/test/planning-fixtures";
import { buildGroupConstraints, toAiBrief } from "./constraints";
import {
  BUDGET_FIT_COPY,
  SOFT_BUDGET_STRETCH,
  compareCategories,
  costTable,
  evidenceCount,
  formatChange,
  type CostLine,
} from "./costs";
import { REDACTED_RESOLUTION, REDACTED_SENTENCE, privacyContext, redactDeep, redactText, RESOLUTION_KEYS } from "./privacy";
import { groupReadiness } from "./readiness";
import { CARRIED_NOTE, carryOverAllowances, evidenceContext, supportingRefs, validateItinerary, validateOption } from "./validate";

/**
 * Regression tests for the Milestone 3 stabilization findings: budget
 * privacy, hard vs preferred constraints, contingency, cost reconciliation,
 * evidence and accessibility status.
 */

const hardPair = [
  participant({ budgetDollars: 400, budgetIsHard: true }),
  participant({ budgetDollars: 400, budgetIsHard: true }),
];
const hardGc = buildGroupConstraints(OPEN_TRIP, hardPair);
const hardPrivacy = privacyContext(hardPair, hardGc.budget, SOFT_BUDGET_STRETCH);

describe("budget privacy", () => {
  // Shapes of the text found in persisted Winter Break / Weekend Escape output.
  const leaked = {
    title: "Holiday travel is over budget",
    detail: "The hard cap of $400/person ($800 total for 2) cannot cover 7 holiday nights. Lodging alone is high.",
    resolutions: ["Shorten the trip to 3 nights", "Increase the budget to at least $650–$700 per person to cover 7 holiday nights"],
  };

  it("removes exact private budgets, per person and as a group total", () => {
    const out = JSON.stringify(redactDeep([leaked], hardPrivacy, RESOLUTION_KEYS));
    expect(out).not.toMatch(/\$400|\$800|650|700/);
    expect(out).toContain(REDACTED_SENTENCE);
    expect(out).toContain("Lodging alone is high.");
    expect(out).toContain("Shorten the trip to 3 nights");
    expect(out).toContain(REDACTED_RESOLUTION);
  });

  it("removes an amount matching a private budget even without budget words", () => {
    const text = "Skipped the boat tour to keep total spend well below $400/person. The beach is free.";
    expect(redactText(text, hardPrivacy)).toBe(`${REDACTED_SENTENCE} The beach is free.`);
    // A near match (within 2%) counts too.
    expect(redactText("Total spend lands near $395 each.", hardPrivacy)).toBe(REDACTED_SENTENCE);
  });

  it("protects older stored text at read time, without knowing the budgets", () => {
    expect(redactText(leaked.detail, null)).not.toMatch(/\$400|\$800/);
    expect(redactText("Preferred flights from SF exceed the $400/person budget.", null)).toBe(REDACTED_SENTENCE);
    expect(redactText("Increase the budget to at least $650 per person.", null)).toBe(REDACTED_SENTENCE);
    // Weekend Escape's stored Monterey tradeoff, with no budget word.
    expect(redactText("Kayak tour omitted to keep total spend well below $400/person", null)).toBe(REDACTED_SENTENCE);
  });

  it("keeps shared prices, including 'budget' used as an adjective", () => {
    for (const text of [
      "Budget motels start around $89/night.",
      "Tacos are $12.50 at the market.",
      "The cabin is about $300 a night, split four ways.",
      "Within the group’s budget.",
    ]) {
      expect(redactText(text, null)).toBe(text);
    }
  });

  it("never stores a private budget in shared recommendation output", () => {
    const outcome = {
      researchMode: "none" as const,
      options: [
        {
          option: option({ tradeoffs: ["Omitted the kayak tour to keep total spend well below $400/person"] }),
          validation: validateOption(option(), hardGc, SOURCES),
          duplicate: false,
        },
      ],
      sources: SOURCES,
      queries: [],
      searchEntryPoint: null,
      assumptions: ["Assumed the $800 group total is the hard cap"],
      aiBlockers: [leaked],
    };
    const readiness = groupReadiness({ expected: 2, joined: 2, submitted: 2 });
    const payload = buildRecommendationPayload(outcome, hardGc, readiness, hardPrivacy);
    const shared = JSON.stringify({ ...payload, sources: [] });
    expect(shared).not.toMatch(/\$400|\$800|\b40000\b|\b80000\b/);
  });

  it("never stores a private budget in a shared itinerary", () => {
    const it = itinerary({ overview: "Keeps everyone under their $400 cap. Easy hikes." });
    const outcome = {
      researchMode: "none" as const,
      itinerary: it,
      validation: validateItinerary(it, hardGc, { nights: 2, start: "2027-03-06", sources: SOURCES }),
      sources: SOURCES,
      repaired: false,
    };
    expect(JSON.stringify(buildItineraryPayload(outcome, hardPrivacy))).not.toContain("$400");
  });

  it("tells the model budgets are private (defense in depth only)", () => {
    const prompt = recommendationSynthesisPrompt(toAiBrief(hardGc), { text: "", sources: [] });
    expect(prompt).toMatch(/PRIVACY: budget figures in the brief are private/);
  });
});

describe("hard constraints vs preferences", () => {
  // Everyone is fine with flying; nobody made transport non-negotiable.
  const gc = buildGroupConstraints(OPEN_TRIP, [
    participant({ transportModes: ["fly"], driverRole: null }),
    participant({ transportModes: ["fly"], driverRole: null }),
  ]);

  it("puts accepted transport modes under preferences, not requirements", () => {
    const brief = toAiBrief(gc);
    expect(brief.hardRequirements.allowedTransportModes).toBe("any");
    expect(brief.preferences.transportModesEveryoneAccepts).toEqual(["fly"]);
  });

  it("treats a missed preference as a tradeoff, never a violation", () => {
    const v = validateOption(option({ transport: { ...option().transport, mode: "transit" } }), gc, SOURCES);
    expect(v.checks.find((c) => c.id === "transport")?.status).toBe("tension");
    expect(v.verdict).toBe("recommended");
  });

  it("still rejects a mode ruled out by a non-negotiable", () => {
    const strict = buildGroupConstraints(OPEN_TRIP, [
      participant({ transportModes: ["fly"], driverRole: null, nonNegotiables: ["transport_modes"] }),
    ]);
    expect(validateOption(option(), strict, SOURCES).verdict).toBe("rejected");
  });

  it("asks for scoped, non-absolute infeasibility wording", () => {
    const prompt = recommendationSynthesisPrompt(toAiBrief(gc), { text: "", sources: [] });
    expect(prompt).toMatch(/no option was found within the current constraints/);
    expect(prompt).toMatch(/Never suggest a specific budget amount/);
  });
});

describe("contingency and allowances", () => {
  const gc = buildGroupConstraints(OPEN_TRIP, [participant({ budgetDollars: 600 }), participant({ budgetDollars: 600 })]);
  const estimate = option({
    costs: [
      ...option().costs,
      { category: "contingency", label: "Buffer", allocation: "per_person", amountUsd: 25, evidence: "estimated", sourceRefs: [], note: "" },
    ],
  });

  it("carries the estimate's contingency into an itinerary that dropped it", () => {
    const v = validateItinerary(itinerary(), gc, { nights: 2, start: "2027-03-06", sources: SOURCES, estimate: estimateLines(estimate) });
    const buffer = v.costLines.find((l) => l.category === "contingency");
    expect(buffer).toMatchObject({ amountCents: 2_500, note: CARRIED_NOTE, sourceRefs: [] });
    expect(v.cost.byCategory.contingency.perPersonCents).toBe(2_500);
  });

  it("keeps an itinerary's own, explained contingency instead of adding a second", () => {
    const own: CostLine = { category: "contingency", label: "Smaller buffer", allocation: "per_person", amountCents: 1_500, evidence: "estimated", sourceRefs: [], note: "Fewer paid activities" };
    const merged = carryOverAllowances([own], estimateLines(estimate));
    expect(merged.filter((l) => l.category === "contingency")).toEqual([own]);
  });

  it("carries the contingency through the itinerary pipeline", async () => {
    const provider = new MockProvider().respond(itinerary());
    const out = await runItineraryPipeline({ provider, research: googleGrounding(provider, "maps"), constraints: gc, option: estimate, record: async () => {} });
    expect(out.validation.costLines.some((l) => l.category === "contingency")).toBe(true);
    expect(provider.calls[1].prompt).toMatch(/Keep its contingency and fee lines/);
  });
});

describe("cost display reconciles", () => {
  const lines: CostLine[] = [
    { category: "lodging", label: "Cabin", allocation: "shared", amountCents: 10_000, evidence: "estimated", sourceRefs: [] },
    { category: "food", label: "Meals", allocation: "per_person", amountCents: 4_550, evidence: "estimated", sourceRefs: [] },
    { category: "activities", label: "Beach", allocation: "per_person", amountCents: 0, evidence: "estimated", sourceRefs: [] },
    { category: "fees", label: "Cleaning fee", allocation: "shared", amountCents: null, evidence: "unknown", sourceRefs: [] },
  ];

  it("shows whole-dollar rows that add up exactly to the total", () => {
    const t = costTable(lines, 3);
    const rows = t.rows.map((r) => r.perPersonDollars);
    expect(rows).toEqual([34, 46, 0, null]); // $100 ÷ 3 rounds up to $34; $45.50 to $46
    expect(t.perPersonDollars).toBe(34 + 46 + 0);
    expect(t.rows[0].sharedTotalDollars).toBe(100);
  });

  it("distinguishes genuinely free items from unknown costs", () => {
    const t = costTable(lines, 3);
    expect(t.rows[2]).toMatchObject({ free: true, perPersonDollars: 0 });
    expect(t.rows[3]).toMatchObject({ free: false, perPersonDollars: null });
    expect(t.completeness).toBe("partial");
    expect(t.feesPriced).toBe(false);
  });

  it("pluralizes evidence counts", () => {
    expect(evidenceCount("estimated", 5)).toBe("5 estimates");
    expect(evidenceCount("estimated", 1)).toBe("1 estimate");
    expect(evidenceCount("source_supported", 2)).toBe("2 estimates with sources");
    expect(evidenceCount("unknown", 1)).toBe("1 unknown cost");
  });

  it("explains getaway vs itinerary differences by category", () => {
    const before: CostLine[] = [
      { category: "lodging", label: "Cabin", allocation: "shared", amountCents: 60_000, evidence: "estimated", sourceRefs: [] },
      { category: "contingency", label: "Buffer", allocation: "per_person", amountCents: 2_500, evidence: "estimated", sourceRefs: [] },
    ];
    const after: CostLine[] = [
      { category: "lodging", label: "Cabin", allocation: "shared", amountCents: 66_000, evidence: "estimated", sourceRefs: [] },
      { category: "food", label: "Meals", allocation: "per_person", amountCents: 3_000, evidence: "estimated", sourceRefs: [] },
    ];
    const changes = compareCategories(before, after, 2);
    expect(changes).toEqual([
      { category: "lodging", before: 300, after: 330, change: 30, uncertain: false },
      { category: "food", before: null, after: 30, change: null, uncertain: false },
      { category: "contingency", before: 25, after: null, change: null, uncertain: false },
    ]);
    expect(formatChange(30)).toBe("+$30");
    expect(formatChange(-5)).toBe("−$5");
    expect(formatChange(null)).toBe("—");
  });

  it("labels affordability as based on estimated costs", () => {
    for (const fit of ["fits", "stretch", "over_preferred", "over_hard"] as const) {
      expect(`${BUDGET_FIT_COPY[fit].label} ${BUDGET_FIT_COPY[fit].detail}`).toMatch(/estimated/i);
    }
  });
});

describe("evidence", () => {
  const sources = [
    { ref: 1, title: "Skyscanner: cheap flights SFO to SJC", excerpts: ["Flights from San Francisco start around $89."] },
    { ref: 2, title: "West Cliff Drive – Santa Cruz parks", excerpts: ["West Cliff Drive has a paved, level path with ocean views and public restrooms."] },
  ];

  it("drops a citation whose source doesn't mention the claim", () => {
    const ctx = evidenceContext(sources, ["Santa Cruz"]);
    expect(supportingRefs([1, 2], "Walk West Cliff Drive at sunset", ctx)).toEqual([2]);
    expect(ctx.integrity.unsupportedRefs).toBe(1);
  });

  it("doesn't count the destination's name alone as support", () => {
    const ctx = evidenceContext([{ ref: 1, title: "Santa Cruz travel deals", excerpts: [] }], ["Santa Cruz"]);
    expect(supportingRefs([1], "Santa Cruz boardwalk rides", ctx)).toEqual([]);
  });

  it("downgrades a cost to an estimate when its source doesn't support it", () => {
    const gc = buildGroupConstraints(OPEN_TRIP, [participant()]);
    const v = validateOption(
      option({
        destination: "Santa Cruz",
        costs: [{ category: "lodging", label: "Beach cottage, 2 nights", allocation: "shared", amountUsd: 500, evidence: "source_supported", sourceRefs: [1], note: "" }],
      }),
      gc,
      sources,
    );
    expect(v.costLines[0]).toMatchObject({ evidence: "estimated", sourceRefs: [] });
    expect(v.cleaned.costs[0].sourceRefs).toEqual([]);
  });

  it("deduplicates identical pages but keeps distinct pages on the same site", () => {
    const { sources: out } = extractSources([
      { web: { uri: "https://example.com/a?utm_source=x#top", title: "A" } },
      { web: { uri: "https://example.com/a/", title: "A again" } },
      { web: { uri: "https://example.com/b", title: "B" } },
      { web: { uri: "http://example.com/c", title: "Not https" } },
    ]);
    expect(out.map((s) => s.url)).toEqual(["https://example.com/a", "https://example.com/b"]);
    expect(normalizeSourceUrl("https://example.com/a?id=1")).toBe("https://example.com/a?id=1");
  });

  it("tells the model what each source supports", () => {
    const list = sourceList([{ ref: 1, kind: "web", title: "Guide", url: "https://x.test", excerpts: ["Trail is 2 miles."] }]);
    expect(list).toContain('supports: "Trail is 2 miles."');
    expect(list).not.toContain("https://");
  });

  it("asks research for current, dated figures", () => {
    expect(RESEARCH_SYSTEM("2026-12-02")).toMatch(/Today is 2026-12-02[\s\S]*last 12 months/);
  });

  it("stores only supporting citations from the pipeline", async () => {
    const gc = buildGroupConstraints(OPEN_TRIP, [participant({ budgetDollars: 600 })]);
    const provider = new MockProvider().respond({
      options: [option({ experiences: [{ name: "Eagle Lake hike", detail: "Short climb", sourceRefs: [1, 2] }] })],
      blockers: [],
      assumptions: [],
    });
    const out = await runRecommendationPipeline({ provider, research: googleGrounding(provider, "search"), constraints: gc, record: async () => {} });
    expect(out.options[0].option.experiences[0].sourceRefs).toEqual([1]);
  });
});

describe("accessibility and dietary status", () => {
  const gc = buildGroupConstraints(OPEN_TRIP, [participant({ accessibility: ["near_restroom"] })]);
  const ctx = { nights: 2, start: "2027-03-06", sources: SOURCES };

  it("reports a need the itinerary addresses as planned, not 'not addressed'", () => {
    const v = validateItinerary(
      itinerary({ needsAddressed: [{ need: "near_restroom", how: "Every stop has public restrooms.", sourceRefs: [] }] }),
      gc,
      ctx,
    );
    const check = v.checks.find((c) => c.id === "need:near_restroom");
    expect(check?.status).toBe("planned");
    expect(check?.detail).toMatch(/Not independently verified/);
  });

  it("says when a need isn't addressed", () => {
    const v = validateItinerary(itinerary(), gc, ctx);
    expect(v.checks.find((c) => c.id === "need:near_restroom")).toMatchObject({ status: "unresolved" });
  });

  it("never marks a hard need as validated, even with a supporting source", () => {
    const sources = [{ ref: 1, title: "Park facilities", excerpts: ["The park has public restrooms near the trailhead."] }];
    const v = validateItinerary(
      itinerary({ needsAddressed: [{ need: "near_restroom", how: "Restrooms at the trailhead.", sourceRefs: [1] }] }),
      gc,
      { ...ctx, sources },
    );
    const check = v.checks.find((c) => c.id === "need:near_restroom");
    expect(check?.status).toBe("evidence");
    expect(check?.detail).toMatch(/not verified/);
  });

  it("asks the itinerary to say how it handles each need", () => {
    const prompt = itinerarySynthesisPrompt(toAiBrief(gc), option(), { text: "", sources: [] });
    expect(prompt).toMatch(/"needsAddressed" must have one entry/);
  });
});

describe("category totals match the rows", () => {
  it("sums each category's displayed whole-dollar rows", () => {
    const t = costTable(
      [
        { category: "fees", label: "Lodging tax", allocation: "shared", amountCents: 4_150, evidence: "estimated", sourceRefs: [] },
        { category: "fees", label: "Parking", allocation: "per_person", amountCents: 500, evidence: "estimated", sourceRefs: [] },
        { category: "food", label: "Meals", allocation: "per_person", amountCents: null, evidence: "unknown", sourceRefs: [] },
      ],
      2,
    );
    expect(t.byCategory).toEqual([
      { category: "food", perPersonDollars: 0, unknown: true },
      { category: "fees", perPersonDollars: 21 + 5, unknown: false },
    ]);
    expect(t.byCategory.reduce((s, c) => s + c.perPersonDollars, 0)).toBe(t.perPersonDollars);
  });
});
