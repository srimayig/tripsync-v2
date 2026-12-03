import type { AiProvider } from "@/ai/provider";
import { runRecommendationPipeline } from "@/ai/pipeline";
import { EMPTY_USAGE, type Prices, type Usage } from "@/ai/pricing";
import { AiError } from "@/ai/provider";
import type { ResearchSource } from "@/ai/research";
import { buildGroupConstraints } from "@/domain/planning/constraints";
import { SCENARIOS, scenarioParticipants, type Scenario } from "./scenarios";
import { addUsage, scoreRun, type RunMetrics } from "./score";

/**
 * Runs scenarios against a provider and scores them. Used by the offline
 * tests (mock provider) and the opt-in live comparison (real models).
 * Stops making calls once `maxCalls` is reached.
 */
export async function runScenarios(args: {
  provider: AiProvider;
  prices: Prices;
  scenarios?: Scenario[];
  maxCalls: number;
  /** External research to evaluate with; null (the default) evaluates ungrounded planning. */
  research?: ResearchSource | null;
}): Promise<{ runs: RunMetrics[]; calls: number; skipped: string[] }> {
  const runs: RunMetrics[] = [];
  const skipped: string[] = [];
  let calls = 0;
  for (const s of args.scenarios ?? SCENARIOS) {
    const constraints = buildGroupConstraints(s.trip, scenarioParticipants(s));
    let usage: Usage = EMPTY_USAGE;
    if (constraints.blockers.length > 0) {
      runs.push(scoreRun({ scenario: s.id, model: args.provider.model, constraints, outcome: null, error: null, usage, prices: args.prices, expect: s.expect }));
      continue;
    }
    // Each recommendation run makes 1 call (synthesis), or 2 with research.
    const perRun = args.research ? 2 : 1;
    if (calls + perRun > args.maxCalls) {
      skipped.push(s.id);
      continue;
    }
    let outcome = null;
    let error: string | null = null;
    try {
      outcome = await runRecommendationPipeline({
        provider: args.provider,
        research: args.research ?? null,
        constraints,
        record: async (_op, u) => {
          calls += 1;
          usage = addUsage(usage, u);
        },
        signal: AbortSignal.timeout(150_000),
      });
    } catch (e) {
      error = e instanceof AiError ? e.code : "internal";
      if (!(e instanceof AiError) || !e.usage) calls += 1;
    }
    runs.push(scoreRun({ scenario: s.id, model: args.provider.model, constraints, outcome, error, usage, prices: args.prices, expect: s.expect }));
  }
  return { runs, calls, skipped };
}
