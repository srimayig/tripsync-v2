import { describe, expect, it, vi } from "vitest";
import { readAiConfig } from "@/ai/config";
import { estimateMicros, worstCaseMicros, EMPTY_USAGE } from "@/ai/pricing";
import { runItineraryPipeline, runRecommendationPipeline, plannedCalls } from "@/ai/pipeline";
import { AiError } from "@/ai/provider";
import { googleGrounding, planningResearch } from "@/ai/research";
import { buildItineraryPayload, buildRecommendationPayload } from "@/server/planning/payload";
import { MockProvider } from "@/test/mock-provider";
import { OPEN_TRIP, itinerary, option, participant } from "@/test/planning-fixtures";
import { buildGroupConstraints } from "./constraints";
import { SOFT_BUDGET_STRETCH } from "./costs";
import { privacyContext } from "./privacy";
import { groupReadiness } from "./readiness";
import { isShareable, researchModeOf } from "./research-mode";

/**
 * Provider-compliance adjustment: grounding is off by default, planning runs
 * in an explicit ungrounded mode, nothing falls back silently, grounded and
 * legacy content is never shareable, and spend estimates follow per-query
 * grounding prices.
 */

vi.mock("server-only", () => ({}));

const ENV = { AI_PROVIDER: "gemini", AI_API_KEY: "test-key-not-used-0000000000", AI_MODEL: "gemini-3.8-flash" };
const gc = buildGroupConstraints(OPEN_TRIP, [participant({ budgetDollars: 600 }), participant({ budgetDollars: 600 })]);

describe("configuration", () => {
  it("turns Google Search and Maps grounding off by default", () => {
    const s = readAiConfig(ENV);
    if (s.state !== "ready") throw new Error(s.state);
    expect(s.config.grounding).toEqual({ search: false, maps: false });
    expect(planningResearch(new MockProvider(), s.config)).toEqual({ recommendations: null, itinerary: null });
  });

  it("enables each grounding source independently", () => {
    const s = readAiConfig({ ...ENV, AI_GROUNDING_MAPS: "true" });
    if (s.state !== "ready") throw new Error(s.state);
    const r = planningResearch(new MockProvider(), s.config);
    expect(r.recommendations).toBeNull();
    expect(r.itinerary?.mode).toBe("google_maps");
  });

  it("defaults to conservative per-query grounding and 2027 token prices", () => {
    const s = readAiConfig(ENV);
    if (s.state !== "ready") throw new Error(s.state);
    expect(s.config.prices).toEqual({ inputPerMTok: 1.5, outputPerMTok: 7.5, groundedQuery: 0.014, reserveGroundedQueries: 10 });
  });
});

describe("pricing", () => {
  const prices = { inputPerMTok: 1.5, outputPerMTok: 7.5, groundedQuery: 0.014, reserveGroundedQueries: 10 };
  it("bills grounding per search query", () => {
    expect(estimateMicros({ ...EMPTY_USAGE, groundedRequests: 3 }, prices)).toBe(42_000);
  });
  it("reserves for several queries per grounded call, and none when ungrounded", () => {
    const grounded = worstCaseMicros(plannedCalls("recommendations", 4_096, true), 1, prices);
    const ungrounded = worstCaseMicros(plannedCalls("recommendations", 4_096, false), 1, prices);
    expect(grounded - ungrounded).toBeGreaterThanOrEqual(10 * 14_000);
  });
});

describe("ungrounded planning", () => {
  it("makes no research call, cites nothing and treats every cost as an estimate", async () => {
    const provider = new MockProvider().respond({ options: [option()], blockers: [], assumptions: [] });
    const out = await runRecommendationPipeline({ provider, research: null, constraints: gc, record: async () => {} });
    expect(provider.calls.map((c) => c.kind)).toEqual(["structured"]);
    expect(provider.calls[0].prompt).toContain("NO EXTERNAL RESEARCH");
    expect(provider.calls[0].prompt).not.toMatch(/<sources>\n|<research_notes>\n/);
    expect(out).toMatchObject({ researchMode: "none", sources: [], queries: [], searchEntryPoint: null });
    const o = out.options[0];
    expect(o.validation.costLines.every((l) => l.evidence !== "source_supported" && l.sourceRefs.length === 0)).toBe(true);
    expect(JSON.stringify(o.option)).not.toMatch(/"sourceRefs":\[\d/);
  });

  it("builds an itinerary without research, keeping needs unverified", async () => {
    const needs = buildGroupConstraints(OPEN_TRIP, [participant({ accessibility: ["near_restroom"] })]);
    const provider = new MockProvider().respond(
      itinerary({ needsAddressed: [{ need: "near_restroom", how: "Stops at visitor centers.", sourceRefs: [1] }] }),
    );
    const out = await runItineraryPipeline({ provider, research: null, constraints: needs, option: option(), record: async () => {} });
    expect(provider.calls.map((c) => c.kind)).toEqual(["structured"]);
    expect(out.researchMode).toBe("none");
    expect(out.validation.checks.find((c) => c.id === "need:near_restroom")?.status).toBe("planned");
  });

  it("fails, rather than falling back, when configured research fails", async () => {
    const provider = new MockProvider(new AiError("unavailable", "down"));
    provider.respond({ options: [option()], blockers: [], assumptions: [] });
    await expect(
      runRecommendationPipeline({ provider, research: googleGrounding(provider, "search"), constraints: gc, record: async () => {} }),
    ).rejects.toMatchObject({ code: "unavailable" });
    expect(provider.calls.map((c) => c.kind)).toEqual(["research"]);
  });
});

describe("shared display", () => {
  it("only ungrounded content may be shown to the group or built on", () => {
    expect(isShareable(researchModeOf("none"))).toBe(true);
    for (const v of ["google_search", "google_maps", undefined, null, "", "other"]) {
      expect(isShareable(researchModeOf(v))).toBe(false);
    }
  });

  it("records the research mode on everything stored", async () => {
    const privacy = privacyContext([], gc.budget, SOFT_BUDGET_STRETCH);
    const provider = new MockProvider().respond({ options: [option()], blockers: [], assumptions: [] }, itinerary());
    const recs = await runRecommendationPipeline({ provider, research: null, constraints: gc, record: async () => {} });
    const p = buildRecommendationPayload(recs, gc, groupReadiness({ expected: 2, joined: 2, submitted: 2 }), privacy);
    expect(p.summary.researchMode).toBe("none");
    expect(p.options.every((o) => o.content.researchMode === "none")).toBe(true);
    const it = await runItineraryPipeline({ provider, research: null, constraints: gc, option: option(), record: async () => {} });
    expect(buildItineraryPayload(it, privacy).overview.researchMode).toBe("none");
  });
});
