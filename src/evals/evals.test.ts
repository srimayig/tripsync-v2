import { describe, expect, it, vi } from "vitest";
import { AiError } from "@/ai/provider";
import { MockProvider } from "@/test/mock-provider";
import { option } from "@/test/planning-fixtures";
import { runScenarios } from "./run";
import { SCENARIOS } from "./scenarios";
import { summarizeByModel } from "./score";

vi.mock("server-only", () => ({}));

/** Offline: exercises the harness and its scoring with a mock provider. No paid calls. */

const PRICES = { inputPerMTok: 1, outputPerMTok: 6, groundedQuery: 0.035, reserveGroundedQueries: 1 };
const byId = (id: string) => SCENARIOS.filter((s) => s.id === id);

describe("evaluation harness (offline)", () => {
  it("covers the required scenario types", () => {
    expect(SCENARIOS.map((s) => s.id)).toEqual(
      expect.arrayContaining([
        "conflicting-budgets",
        "incompatible-hard-constraints",
        "flexible-dates",
        "fixed-destination",
        "transport-restrictions",
        "incomplete-checkins",
        "dietary-accessibility",
      ]),
    );
  });

  it("detects deterministic blockers without calling the provider", async () => {
    const provider = new MockProvider();
    const { runs, calls } = await runScenarios({ provider, prices: PRICES, scenarios: byId("incompatible-hard-constraints"), maxCalls: 10 });
    expect(calls).toBe(0);
    expect(runs[0]).toMatchObject({ blockedBeforeAi: true, expectationMet: true });
  });

  it("scores hard-constraint violations, fabricated sources and costs", async () => {
    const provider = new MockProvider().respond({
      options: [
        option(),
        option({ destination: "Monterey", transport: { ...option().transport, mode: "fly" }, sourceRefs: [42] }),
      ],
      blockers: [],
      assumptions: [],
    });
    const { runs, calls } = await runScenarios({ provider, prices: PRICES, scenarios: byId("transport-restrictions"), maxCalls: 10 });
    expect(calls).toBe(1); // ungrounded by default: synthesis only
    expect(runs[0]).toMatchObject({ schemaValid: true, hardViolations: 2, falseAffordability: 0, budgetInconsistencies: 0 });
    expect(runs[0].invalidSourceRefs).toBeGreaterThan(0);
    expect(runs[0].estimatedMicros).toBeGreaterThan(0);
  });

  it("records malformed output as a schema failure", async () => {
    const provider = new MockProvider().fail(new AiError("malformed", "bad"));
    const { runs } = await runScenarios({ provider, prices: PRICES, scenarios: byId("flexible-dates"), maxCalls: 10 });
    expect(runs[0]).toMatchObject({ schemaValid: false, error: "malformed", expectationMet: false });
  });

  it("stops at the request budget", async () => {
    const provider = new MockProvider().respond({ options: [option()], blockers: [], assumptions: [] });
    const { calls, skipped } = await runScenarios({ provider, prices: PRICES, scenarios: [...byId("flexible-dates"), ...byId("fixed-destination")], maxCalls: 1 });
    expect(calls).toBe(1);
    expect(skipped).toEqual(["fixed-destination"]);
    expect(summarizeByModel([])).toEqual([]);
  });
});
