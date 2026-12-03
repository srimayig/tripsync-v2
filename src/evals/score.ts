import type { RecommendationOutcome } from "@/ai/pipeline";
import { estimateMicros, type Prices, type Usage } from "@/ai/pricing";
import type { GroupConstraints } from "@/domain/planning/constraints";
import { summarizeCosts } from "@/domain/planning/costs";

/**
 * Automatic metrics for one scenario run. These catch objective failures;
 * the human-review rubric (docs/ai-eval-rubric.md) covers quality.
 */

export type RunMetrics = {
  scenario: string;
  model: string;
  /** Pipeline produced schema-valid output (false = malformed/failed). */
  schemaValid: boolean;
  error: string | null;
  blockedBeforeAi: boolean;
  options: number;
  recommended: number;
  /** Options the model proposed that broke a hard constraint (lower is better). */
  hardViolations: number;
  /** Recommended options whose stored totals don't recompute exactly. */
  budgetInconsistencies: number;
  /** Options shown as affordable while costs were incomplete (must be 0). */
  falseAffordability: number;
  /** Source references to sources that weren't retrieved (fabricated). */
  invalidSourceRefs: number;
  sources: number;
  duplicates: number;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  estimatedMicros: number;
  expectationMet: boolean;
};

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    thinkingTokens: a.thinkingTokens + b.thinkingTokens,
    toolPromptTokens: a.toolPromptTokens + b.toolPromptTokens,
    groundedRequests: a.groundedRequests + b.groundedRequests,
    latencyMs: a.latencyMs + b.latencyMs,
  };
}

export function scoreRun(args: {
  scenario: string;
  model: string;
  constraints: GroupConstraints;
  outcome: RecommendationOutcome | null;
  error: string | null;
  usage: Usage;
  prices: Prices;
  expect: { blocked?: boolean; minRecommended?: number };
}): RunMetrics {
  const { outcome, constraints } = args;
  const blockedBeforeAi = constraints.blockers.length > 0;
  const options = outcome?.options ?? [];
  const recommended = options.filter((o) => o.validation.verdict === "recommended");
  const hardViolations = options.filter((o) =>
    o.validation.checks.some((c) => c.status === "violated" && c.id !== "distinct"),
  ).length;
  const budgetInconsistencies = recommended.filter((o) => {
    const again = summarizeCosts(o.validation.costLines, constraints.participants);
    return again.perPersonCents !== o.validation.cost.perPersonCents || again.groupTotalCents !== o.validation.cost.groupTotalCents;
  }).length;
  const falseAffordability = options.filter(
    (o) => o.validation.cost.completeness === "partial" && o.validation.budgetFit === "fits",
  ).length;
  const recommendedCount = recommended.length;
  const expectationMet = args.expect.blocked
    ? blockedBeforeAi
    : !blockedBeforeAi && args.error === null && recommendedCount >= (args.expect.minRecommended ?? 1);

  return {
    scenario: args.scenario,
    model: args.model,
    schemaValid: outcome !== null || blockedBeforeAi,
    error: args.error,
    blockedBeforeAi,
    options: options.length,
    recommended: recommendedCount,
    hardViolations,
    budgetInconsistencies,
    falseAffordability,
    invalidSourceRefs: options.reduce((n, o) => n + o.validation.integrity.invalidRefs, 0),
    sources: outcome?.sources.length ?? 0,
    duplicates: options.filter((o) => o.duplicate).length,
    latencyMs: args.usage.latencyMs,
    inputTokens: args.usage.inputTokens + args.usage.toolPromptTokens,
    outputTokens: args.usage.outputTokens,
    thinkingTokens: args.usage.thinkingTokens,
    estimatedMicros: estimateMicros(args.usage, args.prices),
    expectationMet,
  };
}

/** Per-model averages for a quick comparison table. */
export function summarizeByModel(runs: RunMetrics[]) {
  const models = [...new Set(runs.map((r) => r.model))];
  return models.map((model) => {
    const rs = runs.filter((r) => r.model === model);
    const avg = (f: (r: RunMetrics) => number) => Math.round(rs.reduce((t, r) => t + f(r), 0) / Math.max(1, rs.length));
    return {
      model,
      runs: rs.length,
      schemaValid: `${rs.filter((r) => r.schemaValid).length}/${rs.length}`,
      expectationsMet: `${rs.filter((r) => r.expectationMet).length}/${rs.length}`,
      hardViolations: rs.reduce((t, r) => t + r.hardViolations, 0),
      falseAffordability: rs.reduce((t, r) => t + r.falseAffordability, 0),
      budgetInconsistencies: rs.reduce((t, r) => t + r.budgetInconsistencies, 0),
      invalidSourceRefs: rs.reduce((t, r) => t + r.invalidSourceRefs, 0),
      avgLatencyMs: avg((r) => r.latencyMs),
      avgTokens: avg((r) => r.inputTokens + r.outputTokens + r.thinkingTokens),
      estimatedUsd: (rs.reduce((t, r) => t + r.estimatedMicros, 0) / 1_000_000).toFixed(4),
    };
  });
}
