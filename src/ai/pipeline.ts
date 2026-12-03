import type { AiItinerary, AiOption } from "@/domain/planning/ai-schemas";
import { aiItinerary, aiRecommendations } from "@/domain/planning/ai-schemas";
import { toAiBrief, type GroupConstraints } from "@/domain/planning/constraints";
import { nearDuplicateIndexes } from "@/domain/planning/distinct";
import {
  evidenceContext,
  toCostLines,
  validateItinerary,
  validateOption,
  type Check,
  type ItineraryValidation,
  type OptionValidation,
} from "@/domain/planning/validate";
import type { CallBound, Usage } from "./pricing";
import {
  ITINERARY_RESEARCH_SYSTEM,
  RESEARCH_SYSTEM,
  itineraryRepairPrompt,
  itineraryResearchPrompt,
  itinerarySynthesisPrompt,
  recommendationResearchPrompt,
  recommendationSynthesisPrompt,
} from "./prompts";
import { AiError, type AiProvider, type GroundedSource } from "./provider";

/**
 * The planning pipeline, independent of any provider or database:
 *   research (grounded) → structured synthesis → deterministic validation.
 * Grounded search and structured output run as separate calls because the
 * configured model doesn't search when both are requested together.
 * Every call's usage is reported to `record`, including failed calls.
 */

export type RecordCall = (operation: string, usage: Usage, succeeded: boolean) => Promise<void>;

export const TOKEN_BOUNDS = {
  research: { maxInputTokens: 6_000, maxOutputTokens: 3_000 },
  synthesis: { maxInputTokens: 16_000, maxOutputTokens: 8_000 },
} as const;

/** Planned calls, for reserving worst-case spend before starting. */
export function plannedCalls(kind: "recommendations" | "itinerary", maxThinkingTokens: number): CallBound[] {
  const research = { ...TOKEN_BOUNDS.research, maxThinkingTokens, grounded: true };
  const synthesis = { ...TOKEN_BOUNDS.synthesis, maxThinkingTokens, grounded: false };
  // Itineraries may make one repair attempt.
  return kind === "recommendations" ? [research, synthesis] : [research, synthesis, synthesis];
}

async function tracked<T extends { usage: Usage }>(
  operation: string,
  record: RecordCall,
  run: () => Promise<T>,
): Promise<T> {
  try {
    const result = await run();
    await record(operation, result.usage, true);
    return result;
  } catch (error) {
    if (error instanceof AiError) {
      error.operation ??= operation;
      if (error.usage) await record(operation, error.usage, false);
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Recommendations
// ---------------------------------------------------------------------------

export type ValidatedOption = { option: AiOption; validation: OptionValidation; duplicate: boolean };

export type RecommendationOutcome = {
  options: ValidatedOption[];
  sources: GroundedSource[];
  queries: string[];
  /** Google Search Suggestions HTML, which must be displayed with grounded results. */
  searchEntryPoint: string | null;
  assumptions: string[];
  /** Blockers the AI reported when it couldn't find feasible options. */
  aiBlockers: { title: string; detail: string; resolutions: string[] }[];
};

export async function runRecommendationPipeline(args: {
  provider: AiProvider;
  constraints: GroupConstraints;
  record: RecordCall;
  signal?: AbortSignal;
}): Promise<RecommendationOutcome> {
  const { provider, constraints, record, signal } = args;
  const brief = toAiBrief(constraints);

  const research = await tracked("recommendations.research", record, () =>
    provider.research({
      operation: "recommendations.research",
      system: RESEARCH_SYSTEM(today()),
      prompt: recommendationResearchPrompt(brief),
      tool: "search",
      maxOutputTokens: TOKEN_BOUNDS.research.maxOutputTokens,
      signal,
    }),
  );

  const synthesis = await tracked("recommendations.synthesis", record, () =>
    provider.generateStructured({
      operation: "recommendations.synthesis",
      system: "You produce structured, honest travel plans that follow every rule given.",
      prompt: recommendationSynthesisPrompt(brief, research),
      schema: aiRecommendations,
      maxOutputTokens: TOKEN_BOUNDS.synthesis.maxOutputTokens,
      signal,
    }),
  );

  const duplicates = nearDuplicateIndexes(synthesis.data.options);
  const options = synthesis.data.options.map((option, i) => {
    const validation = validateOption(option, constraints, research.sources);
    const duplicate = duplicates.has(i);
    if (duplicate) {
      validation.verdict = "rejected";
      validation.checks.push({
        id: "distinct",
        label: "Different enough",
        status: "violated",
        detail: "Too similar to another option, so it isn’t shown as a separate choice.",
      } satisfies Check);
    }
    // Store the option with citations reduced to sources that support them.
    return { option: validation.cleaned, validation, duplicate };
  });

  return {
    options,
    sources: research.sources,
    queries: research.queries,
    searchEntryPoint: research.searchEntryPoint,
    assumptions: synthesis.data.assumptions,
    aiBlockers: synthesis.data.blockers,
  };
}

// ---------------------------------------------------------------------------
// Itinerary
// ---------------------------------------------------------------------------

export type ItineraryOutcome = {
  itinerary: AiItinerary;
  validation: ItineraryValidation;
  sources: GroundedSource[];
  repaired: boolean;
};

export async function runItineraryPipeline(args: {
  provider: AiProvider;
  constraints: GroupConstraints;
  option: AiOption;
  record: RecordCall;
  signal?: AbortSignal;
}): Promise<ItineraryOutcome> {
  const { provider, constraints, option, record, signal } = args;
  const brief = toAiBrief(constraints);

  const research = await tracked("itinerary.research", record, () =>
    provider.research({
      operation: "itinerary.research",
      system: ITINERARY_RESEARCH_SYSTEM,
      prompt: itineraryResearchPrompt(brief, option),
      tool: "maps",
      maxOutputTokens: TOKEN_BOUNDS.research.maxOutputTokens,
      signal,
    }),
  );

  const prompt = itinerarySynthesisPrompt(brief, option, research);
  const context = {
    nights: option.nights,
    start: option.dates.start,
    sources: research.sources,
    place: [option.destination, option.region],
    estimate: estimateLines(option),
  };

  const first = await tracked("itinerary.synthesis", record, () =>
    provider.generateStructured({
      operation: "itinerary.synthesis",
      system: "You produce structured, realistic, honest itineraries that follow every rule given.",
      prompt,
      schema: aiItinerary,
      maxOutputTokens: TOKEN_BOUNDS.synthesis.maxOutputTokens,
      signal,
    }),
  );
  let itinerary = first.data;
  let validation = validateItinerary(itinerary, constraints, context);
  let repaired = false;

  // At most one repair attempt, and only for problems the model can fix.
  if (!validation.valid && validation.repairable.length > 0) {
    const second = await tracked("itinerary.repair", record, () =>
      provider.generateStructured({
        operation: "itinerary.repair",
        system: "You correct itineraries so they pass every listed check.",
        prompt: itineraryRepairPrompt(prompt, itinerary, validation.repairable),
        schema: aiItinerary,
        maxOutputTokens: TOKEN_BOUNDS.synthesis.maxOutputTokens,
        signal,
      }),
    );
    itinerary = second.data;
    validation = validateItinerary(itinerary, constraints, context);
    repaired = true;
  }

  return { itinerary: validation.cleaned, validation, sources: research.sources, repaired };
}

/**
 * The chosen option's cost lines, used to carry its allowances (contingency,
 * fees) into the itinerary. Its citations refer to the earlier research, so
 * they're dropped here.
 */
export function estimateLines(option: AiOption) {
  return toCostLines(
    option.costs.map((c) => ({ ...c, sourceRefs: [] })),
    evidenceContext([]),
  );
}

/** Today's date (UTC) for research prompts, so the model prefers current figures. */
function today() {
  return new Date().toISOString().slice(0, 10);
}
