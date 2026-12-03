import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it, vi } from "vitest";
import { readAiConfig } from "@/ai/config";
import { GeminiProvider } from "@/ai/gemini";
import { SCENARIOS } from "./scenarios";
import { runScenarios } from "./run";
import { planningResearch } from "@/ai/research";
import { summarizeByModel, type RunMetrics } from "./score";

vi.mock("server-only", () => ({}));

/**
 * LIVE model comparison. Makes real, billable calls. Never part of `pnpm test`.
 * Run explicitly:  pnpm ai:eval
 * Requires AI_EVAL_LIVE=1. Settings (env):
 *   AI_EVAL_MODELS        comma-separated model ids (default: AI_MODEL)
 *   AI_EVAL_SCENARIOS     comma-separated scenario ids (default: all)
 *   AI_EVAL_MAX_REQUESTS  hard cap on provider calls across all models (default 8)
 * Writes evals-output/<timestamp>.json for human review (see docs/ai-eval-rubric.md).
 */

it("compares models on synthetic scenarios", { timeout: 30 * 60_000 }, async () => {
  if (process.env.AI_EVAL_LIVE !== "1") {
    console.log("Skipped: set AI_EVAL_LIVE=1 to make real (billable) calls.");
    return;
  }
  const status = readAiConfig();
  if (status.state !== "ready") throw new Error(`AI isn't ready: ${status.reason}`);
  const models = (process.env.AI_EVAL_MODELS ?? status.config.model).split(",").map((m) => m.trim()).filter(Boolean);
  const wanted = process.env.AI_EVAL_SCENARIOS?.split(",").map((s) => s.trim());
  const scenarios = wanted ? SCENARIOS.filter((s) => wanted.includes(s.id)) : SCENARIOS;
  let remaining = Math.min(Number(process.env.AI_EVAL_MAX_REQUESTS ?? 8), 60);

  const runs: RunMetrics[] = [];
  const skipped: string[] = [];
  for (const model of models) {
    const provider = new GeminiProvider({ ...status.config, model });
    // Same research configuration as production (grounding off unless enabled).
    const research = planningResearch(provider, status.config).recommendations;
    const result = await runScenarios({ provider, prices: status.config.prices, scenarios, maxCalls: remaining, research });
    remaining -= result.calls;
    runs.push(...result.runs);
    skipped.push(...result.skipped.map((s) => `${model}:${s}`));
  }

  console.table(summarizeByModel(runs));
  if (skipped.length) console.log(`Skipped (request budget reached): ${skipped.join(", ")}`);
  const dir = join(process.cwd(), "evals-output");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify({ models, scenarios: scenarios.map((s) => s.id), runs, skipped }, null, 2));
  console.log(`Wrote ${file}. Estimated cost is an estimate from configured prices, not a bill.`);
});
