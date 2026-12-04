import { describe, expect, it, vi } from "vitest";
import type { Change } from "@/domain/proposals/change";
import type { CostLine } from "@/domain/planning/costs";
import type { ItineraryView } from "@/server/planning/queries";
import { form, participant } from "@/test/planning-fixtures";
import type { PlanningInputs } from "@/server/planning/store";
import { applyProposal, createProposal, evaluateLive, respondToPlan, type CollaborationDeps } from "./service";
import type { ProposalView } from "./queries";

vi.mock("server-only", () => ({}));

const TRIP = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const IT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PROPOSAL = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const USER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const KEY = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const cost = (category: CostLine["category"], label: string, amountCents: number | null, allocation: CostLine["allocation"] = "shared"): CostLine => ({
  category, label, allocation, amountCents, evidence: amountCents === null ? "unknown" : "estimated", sourceRefs: [],
});

const LATEST: ItineraryView = {
  id: IT, researchMode: "none", optionId: "o", version: 1, createdAt: "2026-12-03T00:00:00Z", status: "valid", staleReasons: [],
  participantCount: 2, title: "Russian River weekend", overview: "Redwoods and river.", mealPlan: "Cook in.", needsAddressed: [],
  verificationNeeded: ["Check cabin heating"], days: [{ day: 1, date: null, theme: "Arrive" }, { day: 2, date: null, theme: "Home" }],
  logistics: null, repaired: false, checks: [{ id: "need:vegetarian", label: "Vegetarian", status: "planned", detail: "Planned" }],
  perPersonCents: 47_000, costCompleteness: "complete", budgetFit: "fits", sources: [],
  items: [
    { day: 1, date: null, position: 1, slot: "travel", kind: "travel", title: "Drive up", details: "", durationMinutes: 150, optional: false, sourceRefs: [] },
    { day: 1, date: null, position: 2, slot: "overnight", kind: "stay", title: "Cabin", details: "", durationMinutes: 0, optional: false, sourceRefs: [] },
    { day: 2, date: null, position: 1, slot: "travel", kind: "travel", title: "Drive home", details: "", durationMinutes: 150, optional: false, sourceRefs: [] },
  ],
  costs: [cost("transport", "Gas", 12_000), cost("lodging", "Cabin", 60_000), cost("food", "Food", 9_000, "per_person"), cost("contingency", "Buffer", 4_000)],
};

// Two travelers: one with a private firm $500 limit.
const INPUTS: PlanningInputs = {
  trip: { destinationMode: "open", destination: null, expectedGroupSize: null },
  snapshot: { memberCount: 3, submittedCount: 2, lastSubmittedAt: "2026-12-03T10:00:00.123Z" },
  participants: [participant({ budgetDollars: 500, budgetIsHard: true }), participant({ budgetDollars: 800 })],
};

const lodging = (cents: number): Change => ({
  ops: [{ op: "set_cost", replaces: { category: "lodging", label: "Cabin" }, line: { category: "lodging", label: "Lodge", allocation: "shared", amountCents: cents } }],
});

function deps(overrides: Partial<CollaborationDeps> = {}) {
  const calls = { create: [] as unknown[], apply: [] as unknown[], plan: [] as unknown[] };
  const d: CollaborationDeps = {
    getRole: async () => "traveler",
    loadInputs: async () => INPUTS,
    getLatestItinerary: async () => LATEST,
    getProposal: async () => null,
    createProposal: async (actor, payload) => {
      calls.create.push({ actor, payload });
      return PROPOSAL;
    },
    applyProposal: async (id, actor, snapshot, payload) => {
      calls.apply.push({ id, actor, snapshot, payload });
      return "ffffffff-ffff-4fff-8fff-ffffffffffff";
    },
    respondToPlan: async (itineraryId, actor, response, snapshot, assessment) => {
      calls.plan.push({ itineraryId, actor, response, snapshot, assessment });
    },
    ...overrides,
  };
  return { d, calls };
}

const input = (change: Change) => ({
  tripId: TRIP, itineraryId: IT, kind: "adjust_cost" as const, title: "Nicer lodge", reason: "Hot tub", change, clientKey: KEY, inspirationId: null,
});

const proposal = (change: Change, over: Partial<ProposalView> = {}): ProposalView & { tripId: string } => ({
  id: PROPOSAL, tripId: TRIP, itineraryId: IT, baseVersion: 1, proposedBy: USER, origin: "member", parentId: null, inspirationId: null,
  status: "open", kind: "adjust_cost", title: "Nicer lodge", reason: "", change, storedEvaluation: null, createdAt: "", decidedAt: null,
  appliedItineraryId: null, alternatives: null, responses: [], ...over,
});

describe("creating a proposal", () => {
  it("refuses non-members before reading anyone's constraints", async () => {
    const loadInputs = vi.fn(async () => INPUTS);
    const { d, calls } = deps({ getRole: async () => null, loadInputs });
    expect(await createProposal(d, USER, input(lodging(64_000)))).toMatchObject({ status: "error" });
    expect(loadInputs).not.toHaveBeenCalled();
    expect(calls.create).toEqual([]);
  });

  it("refuses a change written against an older version", async () => {
    const { d } = deps({ getLatestItinerary: async () => ({ ...LATEST, id: "99999999-9999-4999-8999-999999999999" }) });
    const r = await createProposal(d, USER, input(lodging(64_000)));
    expect(r).toMatchObject({ status: "error", message: expect.stringMatching(/plan changed/) });
  });

  it("stores the group-safe evaluation with the proposal, even when it conflicts", async () => {
    const { d, calls } = deps();
    const r = await createProposal(d, USER, input(lodging(80_000)));
    if (r.status !== "ok") throw new Error(r.message);
    expect(r.evaluation.status).toBe("conflict");
    const { payload } = calls.create[0] as { payload: Record<string, unknown> };
    expect(payload).toMatchObject({ itinerary_id: IT, client_key: KEY, input_revision: "3:2:2026-12-03T10:00:00.123Z" });
    expect(JSON.stringify(payload.evaluation)).not.toMatch(/500|50000|firm budget of|\$5/);
    // The traveler who hasn't checked in is mentioned, not ignored.
    expect(r.evaluation.conflicts.map((c) => c.code)).toContain("not_checked_in");
  });

  it("explains changes to things that aren't in the plan", async () => {
    const { d } = deps();
    const r = await createProposal(d, USER, input({ ops: [{ op: "remove_item", day: 2, position: 9 }] }));
    expect(r).toMatchObject({ status: "error", message: expect.stringMatching(/isn’t in the current plan/) });
  });
});

describe("applying a proposal", () => {
  it("blocks a change that now breaks a firm budget, without calling the database", async () => {
    const { d, calls } = deps({ getProposal: async () => proposal(lodging(80_000)) });
    const r = await applyProposal(d, USER, PROPOSAL);
    expect(r.status).toBe("blocked");
    expect(calls.apply).toEqual([]);
  });

  it("re-checks against the latest constraints: a traveler raised their own limit", async () => {
    const raised = { ...INPUTS, participants: [participant({ budgetDollars: 700, budgetIsHard: true }), participant({ budgetDollars: 800 })] };
    const { d, calls } = deps({ getProposal: async () => proposal(lodging(80_000)), loadInputs: async () => raised });
    expect((await applyProposal(d, USER, PROPOSAL)).status).toBe("applied");
    const { snapshot, payload } = calls.apply[0] as { snapshot: object; payload: Record<string, unknown> };
    expect(snapshot).toEqual({ member_count: 3, submitted_count: 2, last_submitted_at: "2026-12-03T10:00:00.123Z" });
    // Totals computed by code: $60 + $400 + $90 + $20 = $570 each.
    expect(payload).toMatchObject({ per_person_cents: 57_000, budget_fit: "fits", cost_completeness: "complete", participant_count: 2 });
    expect((payload.overview as Record<string, unknown>).researchMode).toBe("none");
    expect((payload.costs as { label: string; evidence: string; note: string }[]).find((c) => c.label === "Lodge")).toMatchObject({
      evidence: "estimated",
      note: "Traveler’s estimate, via an approved change.",
    });
    expect((payload.validation as { checks: { id: string }[] }).checks.map((c) => c.id)).toEqual(["need:vegetarian", "pace", "travel", "budget"]);
  });

  it("waits for approvals, and refuses closed or outdated proposals", async () => {
    const missing = deps({ getProposal: async () => proposal(lodging(60_000)), applyProposal: async () => { throw new Error("approvals_missing"); } });
    expect(await applyProposal(missing.d, USER, PROPOSAL)).toEqual({ status: "waiting" });
    const closed = deps({ getProposal: async () => proposal(lodging(60_000), { status: "rejected" }) });
    expect((await applyProposal(closed.d, USER, PROPOSAL)).status).toBe("error");
    const stale = deps({ getProposal: async () => proposal(lodging(60_000), { itineraryId: "99999999-9999-4999-8999-999999999999" }) });
    expect(await applyProposal(stale.d, USER, PROPOSAL)).toMatchObject({ status: "error", message: expect.stringMatching(/plan changed/) });
    const raced = deps({ getProposal: async () => proposal(lodging(60_000)), applyProposal: async () => { throw new Error("inputs_changed"); } });
    expect(await applyProposal(raced.d, USER, PROPOSAL)).toMatchObject({ status: "error", message: expect.stringMatching(/updated their check-in/) });
  });

  it("refuses non-members", async () => {
    const { d, calls } = deps({ getRole: async () => null, getProposal: async () => proposal(lodging(60_000)) });
    expect((await applyProposal(d, USER, PROPOSAL)).status).toBe("error");
    expect(calls.apply).toEqual([]);
  });
});

describe("live evaluation", () => {
  it("re-evaluates current proposals and marks older ones stale", async () => {
    const { groupOf } = await import("./service");
    const group = groupOf(INPUTS);
    const live = evaluateLive(
      [proposal(lodging(80_000)), proposal(lodging(60_000), { id: "x", itineraryId: "old" })],
      LATEST,
      group,
    );
    expect(live.get(PROPOSAL)).toMatchObject({ state: "current", evaluation: { status: "conflict" } });
    expect(live.get("x")).toEqual({ state: "stale" });
    expect(form().budgetDollars).toBe(400);
  });
});

describe("final plan approval", () => {
  const ask = (response: "approve" | "request_changes" = "approve") => ({ tripId: TRIP, itineraryId: IT, response });

  it("re-checks the plan against current constraints and passes the checked inputs to the database", async () => {
    const { d, calls } = deps();
    expect(await respondToPlan(d, USER, ask())).toEqual({ status: "recorded" });
    expect(calls.plan[0]).toMatchObject({
      itineraryId: IT,
      actor: USER,
      response: "approve",
      snapshot: { member_count: 3, submitted_count: 2, last_submitted_at: "2026-12-03T10:00:00.123Z" },
      assessment: { approvable: true, fit: "fits", completeness: "complete" },
    });
  });

  it("refuses approval when a traveler's firm budget is now exceeded, without revealing it", async () => {
    // A traveler lowered their firm limit below the plan's $470 estimate.
    const lowered = { ...INPUTS, participants: [participant({ budgetDollars: 400, budgetIsHard: true }), participant({ budgetDollars: 800 })] };
    const { d, calls } = deps({ loadInputs: async () => lowered });
    const r = await respondToPlan(d, USER, ask());
    if (r.status !== "blocked") throw new Error(r.status);
    expect(r.assessment.blocking.map((b) => b.code)).toEqual(["hard_budget"]);
    expect(JSON.stringify(r.assessment.blocking)).not.toMatch(/400|$4|470/);
    expect(calls.plan).toEqual([]);
    // Asking for changes is still allowed.
    expect(await respondToPlan(d, USER, ask("request_changes"))).toEqual({ status: "recorded" });
  });

  it("refuses a plan that failed a check or needs review, even under budget", async () => {
    const failed = deps({ getLatestItinerary: async () => ({ ...LATEST, checks: [{ id: "need:wheelchair", label: "Step-free access", status: "violated", detail: "" }] }) });
    expect((await respondToPlan(failed.d, USER, ask())).status).toBe("blocked");
    const review = deps({ getLatestItinerary: async () => ({ ...LATEST, status: "needs_review" }) });
    expect((await respondToPlan(review.d, USER, ask())).status).toBe("blocked");
    expect([...failed.calls.plan, ...review.calls.plan]).toEqual([]);
  });

  it("keeps unknown costs unknown: approvable, but recorded as partial", async () => {
    const unknown = { ...LATEST, costs: [...LATEST.costs.filter((c) => c.category !== "lodging"), cost("lodging", "Cabin", null)] };
    const { d, calls } = deps({ getLatestItinerary: async () => unknown });
    expect(await respondToPlan(d, USER, ask())).toEqual({ status: "recorded" });
    expect(calls.plan[0]).toMatchObject({ assessment: { approvable: true, completeness: "partial" } });
  });

  it("refuses non-members, outdated versions, and inputs that changed meanwhile", async () => {
    const stranger = deps({ getRole: async () => null });
    expect((await respondToPlan(stranger.d, USER, ask())).status).toBe("error");
    const old = deps({ getLatestItinerary: async () => ({ ...LATEST, id: "99999999-9999-4999-8999-999999999999" }) });
    expect(await respondToPlan(old.d, USER, ask())).toMatchObject({ status: "error", message: expect.stringMatching(/plan changed/) });
    const raced = deps({ respondToPlan: async () => { throw new Error("inputs_changed"); } });
    expect(await respondToPlan(raced.d, USER, ask())).toMatchObject({ status: "error", message: expect.stringMatching(/updated their check-in/) });
    expect([...stranger.calls.plan, ...old.calls.plan]).toEqual([]);
  });
});
