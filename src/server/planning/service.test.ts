import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AiConfig } from "@/ai/config";
import { AiError } from "@/ai/provider";
import { MockProvider, USAGE } from "@/test/mock-provider";
import { OPEN_TRIP, itinerary, option, participant } from "@/test/planning-fixtures";
import { generateItinerary, generateRecommendations, type PlanningDeps } from "./service";
import type { PlanKind, PlanLogger } from "./log";
import { BeginRefused, StoreError, parsePlanningInputs, type PlanningInputs, type PlanningStore } from "./store";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: () => { throw new Error("no db in unit tests"); } }));

const CONFIG: AiConfig = {
  provider: "gemini",
  apiKey: "test-key-not-used-0000000000",
  model: "mock-model",
  timeoutMs: 10_000,
  maxAttempts: 2,
  maxOutputTokens: 8_192,
  thinkingLevel: "LOW",
  limits: { userDailyGenerations: 4, tripDailyGenerations: 6, appDailyGenerations: 25, appDailyMicros: 2_000_000 },
  prices: { inputPerMTok: 1, outputPerMTok: 6, groundedQuery: 0.035, reserveGroundedQueries: 1 },
  // Grounded runs are exercised here; ungrounded runs have their own tests.
  grounding: { search: true, maps: true },
};

const TRIP = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const REQUEST = "33333333-3333-4333-8333-333333333333";
const OPTION = "44444444-4444-4444-8444-444444444444";

function inputs(over: Partial<PlanningInputs> = {}): PlanningInputs {
  const participants = [
    participant({ budgetDollars: 655, budgetIsHard: true, dietaryNotes: "private note" }),
    participant({ budgetDollars: 777 }),
  ];
  return {
    trip: { ...OPEN_TRIP, expectedGroupSize: 2 },
    snapshot: { memberCount: 2, submittedCount: 2, lastSubmittedAt: "2027-01-01T00:00:00.000Z" },
    participants,
    ...over,
  };
}

function fakeStore(data: PlanningInputs = inputs()) {
  const store = {
    loadInputs: vi.fn<PlanningStore["loadInputs"]>(async () => data),
    begin: vi.fn<PlanningStore["begin"]>(async () => REQUEST),
    recordCall: vi.fn<PlanningStore["recordCall"]>(async () => {}),
    fail: vi.fn<PlanningStore["fail"]>(async () => {}),
    saveRecommendations: vi.fn<PlanningStore["saveRecommendations"]>(async () => "set-id"),
    saveItinerary: vi.fn<PlanningStore["saveItinerary"]>(async () => "itinerary-id"),
    saveAlternatives: vi.fn<PlanningStore["saveAlternatives"]>(async () => 0),
  };
  return store;
}

/** Captures structured log lines so tests can check what is (and isn't) logged. */
function captureLogs() {
  const lines: Record<string, unknown>[] = [];
  const logger = (kind: PlanKind): PlanLogger => {
    const push = (level: string) => (stage: string, fields: object = {}) =>
      lines.push(JSON.parse(JSON.stringify({ level, kind, stage, ...fields })));
    return { correlationId: "test", log: push("info"), error: push("error") };
  };
  return { lines, logger };
}

function deps(store: PlanningStore, provider: MockProvider, role: "organizer" | "traveler" | null = "organizer"): PlanningDeps {
  return {
    logger: () => ({ correlationId: "test", log: () => {}, error: () => {} }),
    store,
    getProvider: vi.fn(() => ({ provider, config: CONFIG })),
    getRole: vi.fn(async () => role),
    getSelection: vi.fn(async () => ({ optionId: OPTION, option: option() })),
  };
}

const recs = () => ({ options: [option()], blockers: [], assumptions: [] });
const input = { userId: USER, tripId: TRIP, proceedWithPartial: false };

describe("generateRecommendations", () => {
  let store: ReturnType<typeof fakeStore>;
  beforeEach(() => {
    store = fakeStore();
  });

  it("refuses non-organizers before loading data or touching the provider", async () => {
    for (const role of ["traveler", null] as const) {
      const provider = new MockProvider();
      const d = deps(store, provider, role);
      expect(await generateRecommendations(d, input)).toMatchObject({ status: "error" });
      expect(d.getProvider).not.toHaveBeenCalled();
      expect(store.loadInputs).not.toHaveBeenCalled();
      expect(provider.calls).toEqual([]);
    }
  });

  it("explains when AI is off, and makes no calls", async () => {
    const d = { ...deps(store, new MockProvider()), getProvider: () => { throw new AiError("disabled", "off"); } };
    expect(await generateRecommendations(d, input)).toEqual({ status: "error", message: expect.stringMatching(/turned off/), recorded: false });
    expect(store.begin).not.toHaveBeenCalled();
  });

  it("asks the organizer to confirm planning with a partial group", async () => {
    store = fakeStore(inputs({ trip: { ...OPEN_TRIP, expectedGroupSize: 4 } }));
    const provider = new MockProvider().respond(recs());
    expect(await generateRecommendations(deps(store, provider), input)).toMatchObject({ status: "needs_confirmation" });
    expect(store.begin).not.toHaveBeenCalled();
    expect(await generateRecommendations(deps(store, provider), { ...input, proceedWithPartial: true })).toMatchObject({ status: "ok" });
  });

  it("returns blockers without reserving or calling AI when hard constraints conflict", async () => {
    store = fakeStore(
      inputs({
        participants: [
          participant({ startDate: "2027-03-01", endDate: "2027-03-04", nonNegotiables: ["dates"] }),
          participant({ startDate: "2027-03-10", endDate: "2027-03-14", nonNegotiables: ["dates"] }),
        ],
      }),
    );
    const provider = new MockProvider();
    const result = await generateRecommendations(deps(store, provider), input);
    expect(result).toMatchObject({ status: "blocked", blockers: [expect.objectContaining({ id: "dates" })] });
    expect(store.begin).not.toHaveBeenCalled();
    expect(provider.calls).toEqual([]);
  });

  it("reserves worst-case spend with limits before calling the provider", async () => {
    const provider = new MockProvider().respond(recs());
    store.begin.mockImplementation(async () => {
      expect(provider.calls).toEqual([]);
      return REQUEST;
    });
    await generateRecommendations(deps(store, provider), input);
    const args = store.begin.mock.calls[0][0];
    expect(args).toMatchObject({ kind: "recommendations", participantCount: 2, inputRevision: "2:2:2027-01-01T00:00:00.000Z", limits: CONFIG.limits });
    expect(args.reserveMicros).toBeGreaterThan(0);
  });

  it("surfaces limit and duplicate refusals without calling the provider", async () => {
    for (const code of ["limit_user", "limit_spend", "generation_in_progress"] as const) {
      store.begin.mockRejectedValueOnce(new BeginRefused(code));
      const provider = new MockProvider();
      const result = await generateRecommendations(deps(store, provider), input);
      expect(result).toMatchObject({ status: "error", message: new BeginRefused(code).message });
      expect(provider.calls).toEqual([]);
    }
  });

  it("saves validated options with usage recorded, and no private data", async () => {
    const provider = new MockProvider().respond(recs());
    expect(await generateRecommendations(deps(store, provider), input)).toEqual({ status: "ok", id: "set-id" });
    expect(store.recordCall).toHaveBeenCalledTimes(2);
    expect(store.recordCall.mock.calls[0][4].estimatedMicros).toBeGreaterThan(0);
    const [, payload] = store.saveRecommendations.mock.calls[0];
    const json = JSON.stringify(payload);
    expect(json).not.toMatch(/private note|655|777|Berkeley/);
    expect(payload).toMatchObject({ options: [expect.objectContaining({ verdict: "recommended", cost_completeness: "complete" })] });
  });

  it("marks the request failed with a safe code when the provider fails", async () => {
    const provider = new MockProvider().fail(new AiError("quota", "429"));
    const result = await generateRecommendations(deps(store, provider), input);
    expect(result).toEqual({ status: "error", message: expect.stringMatching(/usage limit/), recorded: true });
    expect(store.fail).toHaveBeenCalledWith(REQUEST, "quota");
    expect(store.saveRecommendations).not.toHaveBeenCalled();
  });

  it("marks unexpected errors as internal", async () => {
    const provider = new MockProvider().respond(recs());
    store.saveRecommendations.mockRejectedValueOnce(new Error("request_not_running"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await generateRecommendations(deps(store, provider), input)).toMatchObject({ status: "error" });
    expect(store.fail).toHaveBeenCalledWith(REQUEST, "internal");
  });
});

describe("generateItinerary", () => {
  it("requires a selected option", async () => {
    const store = fakeStore();
    const d = { ...deps(store, new MockProvider()), getSelection: async () => null };
    expect(await generateItinerary(d, { userId: USER, tripId: TRIP })).toMatchObject({ status: "error", message: /Choose/ });
    expect(store.begin).not.toHaveBeenCalled();
  });

  it("builds, validates and saves the itinerary for the selected option", async () => {
    const store = fakeStore();
    const provider = new MockProvider().respond(itinerary());
    expect(await generateItinerary(deps(store, provider), { userId: USER, tripId: TRIP })).toEqual({ status: "ok", id: "itinerary-id" });
    expect(store.begin.mock.calls[0][0]).toMatchObject({ kind: "itinerary", optionId: OPTION });
    const payload = store.saveItinerary.mock.calls[0][1] as { status: string; items: unknown[] };
    expect(payload.status).toBe("valid");
    expect(payload.items.length).toBeGreaterThan(5);
  });
});

describe("planning inputs parsing", () => {
  it("skips unparseable check-ins instead of guessing", () => {
    const good = participant();
    const parsed = parsePlanningInputs({
      trip: { destination_mode: "open", destination: null, expected_group_size: 3 },
      member_count: 3,
      submitted_count: 2,
      last_submitted_at: "2027-01-01 00:00:00+00",
      participants: [
        { answers: good.answers, budget_max_cents: 40_000, budget_is_hard: true },
        { answers: { nonsense: true }, budget_max_cents: null, budget_is_hard: null },
      ],
    });
    expect(parsed.participants).toHaveLength(1);
    expect(parsed.participants[0].budget).toEqual({ maxPerPersonCents: 40_000, isHard: true });
    expect(parsed.snapshot.lastSubmittedAt).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("regression: synthesis rejected by the provider after grounded research", () => {
  // Live failure on 2026-12-03: research succeeded (usage recorded), then the
  // structured call failed within ~2 s with no usage. The error was logged
  // nowhere and shown to the user twice.
  const rejected = () =>
    new AiError("rejected", "The AI provider rejected the request.", null, {
      httpStatus: 400,
      providerStatus: "INVALID_ARGUMENT",
      providerMessage: "Invalid JSON payload received.",
    });

  it("records research usage, releases the reservation, and reports the failure once", async () => {
    const store = fakeStore();
    const provider = new MockProvider().fail(rejected());
    const { lines, logger } = captureLogs();
    const result = await generateRecommendations({ ...deps(store, provider), logger }, { ...input, proceedWithPartial: true });

    expect(result).toEqual({ status: "error", message: expect.stringMatching(/couldn’t process/), recorded: true });
    // The research call made before the failure stays accounted for.
    expect(store.recordCall).toHaveBeenCalledTimes(1);
    expect(store.recordCall.mock.calls[0][1]).toBe("recommendations.research");
    // Failing releases the reservation (ai_fail_generation) with a non-retryable code.
    expect(store.fail).toHaveBeenCalledWith(REQUEST, "internal");
    expect(store.saveRecommendations).not.toHaveBeenCalled();

    const failure = lines.find((l) => l.level === "error");
    expect(failure).toMatchObject({
      stage: "pipeline",
      requestId: REQUEST,
      operation: "recommendations.synthesis",
      code: "rejected",
      detail: { httpStatus: 400, providerStatus: "INVALID_ARGUMENT" },
    });
    expect(lines.map((l) => l.stage)).toEqual(
      expect.arrayContaining(["start", "authorize", "provider", "load_inputs", "readiness", "constraints", "reserve", "call", "pipeline", "fail"]),
    );
  });

  it("never logs prompts, traveler answers, budgets or notes", async () => {
    const store = fakeStore();
    const provider = new MockProvider().respond(recs());
    const { lines, logger } = captureLogs();
    await generateRecommendations({ ...deps(store, provider), logger }, input);
    const all = JSON.stringify(lines);
    expect(all).not.toMatch(/private note|Berkeley|655|777|<brief>|research_notes|Cabin weekend/);
    expect(lines.find((l) => l.stage === "validate")).toMatchObject({ options: 1, recommended: 1, sources: 2 });
  });

  it("logs database error codes when saving fails", async () => {
    const store = fakeStore();
    store.saveRecommendations.mockRejectedValueOnce(new StoreError("Planning store error: x", "23514"));
    const { lines, logger } = captureLogs();
    const result = await generateRecommendations({ ...deps(store, new MockProvider().respond(recs())), logger }, input);
    expect(result).toMatchObject({ status: "error", recorded: true });
    expect(lines.find((l) => l.level === "error")).toMatchObject({ stage: "save", dbCode: "23514" });
    expect(store.fail).toHaveBeenCalledWith(REQUEST, "internal");
  });

  it("doesn't flag refusals before a request exists as recorded", async () => {
    const store = fakeStore();
    store.begin.mockRejectedValueOnce(new BeginRefused("limit_trip"));
    expect(await generateRecommendations(deps(store, new MockProvider()), input)).toMatchObject({ status: "error", recorded: false });
  });
});

describe("research mode (grounding off by default)", () => {
  const UNGROUNDED: AiConfig = { ...CONFIG, grounding: { search: false, maps: false } };
  const ungrounded = (store: PlanningStore, provider: MockProvider): PlanningDeps => ({
    ...deps(store, provider),
    getProvider: vi.fn(() => ({ provider, config: UNGROUNDED })),
  });

  it("plans getaways without any research call and records the mode", async () => {
    const store = fakeStore();
    const provider = new MockProvider().respond(recs());
    expect(await generateRecommendations(ungrounded(store, provider), input)).toEqual({ status: "ok", id: "set-id" });
    expect(provider.calls.map((c) => c.kind)).toEqual(["structured"]);
    expect(store.recordCall).toHaveBeenCalledTimes(1);
    const [, payload] = store.saveRecommendations.mock.calls[0];
    expect(payload).toMatchObject({ summary: { researchMode: "none" }, sources: [] });
    expect(JSON.stringify(payload)).not.toContain("source_supported");
  });

  it("reserves less when no research call is planned", async () => {
    const a = fakeStore();
    const b = fakeStore();
    await generateRecommendations(ungrounded(a, new MockProvider().respond(recs())), input);
    await generateRecommendations(deps(b, new MockProvider().respond(recs())), input);
    expect(a.begin.mock.calls[0][0].reserveMicros).toBeLessThan(b.begin.mock.calls[0][0].reserveMicros);
  });

  it("never falls back to ungrounded generation when configured research fails", async () => {
    const store = fakeStore();
    const provider = new MockProvider(new AiError("unavailable", "down", { ...USAGE }));
    provider.respond(recs());
    const result = await generateRecommendations(deps(store, provider), input);
    expect(result).toMatchObject({ status: "error", recorded: true });
    expect(provider.calls.map((c) => c.kind)).toEqual(["research"]);
    expect(store.saveRecommendations).not.toHaveBeenCalled();
    expect(store.fail).toHaveBeenCalledWith(REQUEST, "unavailable");
  });
});
