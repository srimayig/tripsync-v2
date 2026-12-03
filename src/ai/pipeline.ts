import type { AiItinerary, AiOption } from "@/domain/planning/ai-schemas";
import { aiAlternatives, aiItinerary, aiRecommendations, type AiAlternatives } from "@/domain/planning/ai-schemas";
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
  type TravelerIdea,
} from "./prompts";
import { AiError, type AiProvider, type GroundedSource } from "./provider";
import type { ResearchSource } from "./research";
import type { ResearchMode } from "@/domain/planning/research-mode";

/**
 * The planning pipeline, independent of any provider or database:
 *   [research, if a research source is configured] → structured synthesis
 *   → deterministic validation.
 * Without a research source the run is explicitly ungrounded (see
 * research.ts): no research call, no sources, every cost an indicative
 * estimate. A configured research source that fails fails the run.
 * Grounded search and structured output run as separate calls because the
 * configured model doesn't search when both are requested together.
 * Every call's usage is reported to `record`, including failed calls.
 */

export type RecordCall = (operation: string, usage: Usage, succeeded: boolean) => Promise<void>;

export const TOKEN_BOUNDS = {
  research: { maxInputTokens: 6_000, maxOutputTokens: 3_000 },
  synthesis: { maxInputTokens: 16_000, maxOutputTokens: 8_000 },
  alternatives: { maxInputTokens: 8_000, maxOutputTokens: 3_000 },
} as const;

/** Planned calls, for reserving worst-case spend before starting. */
export function plannedCalls(kind: "recommendations" | "itinerary" | "alternative", maxThinkingTokens: number, researched: boolean): CallBound[] {
  // Alternatives: one bounded, ungrounded call, never researched.
  if (kind === "alternative") return [{ ...TOKEN_BOUNDS.alternatives, maxThinkingTokens, grounded: false }];
  const research = { ...TOKEN_BOUNDS.research, maxThinkingTokens, grounded: true };
  const synthesis = { ...TOKEN_BOUNDS.synthesis, maxThinkingTokens, grounded: false };
  // Itineraries may make one repair attempt.
  const generation = kind === "recommendations" ? [synthesis] : [synthesis, synthesis];
  return researched ? [research, ...generation] : generation;
}

type Research = { text: string; sources: GroundedSource[]; queries: string[]; searchEntryPoint: string | null };
const NONE: Research = { text: "", sources: [], queries: [], searchEntryPoint: null };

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
  researchMode: ResearchMode;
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
  /** External research, or null for an explicitly ungrounded run. */
  research: ResearchSource | null;
  constraints: GroupConstraints;
  /** Inspiration-board ideas members chose to use in planning (text only). */
  ideas?: TravelerIdea[];
  record: RecordCall;
  signal?: AbortSignal;
}): Promise<RecommendationOutcome> {
  const { provider, constraints, record, signal } = args;
  const brief = toAiBrief(constraints);
  const source = args.research;

  const research: Research = source
    ? await tracked("recommendations.research", record, () =>
        source.research({
          operation: "recommendations.research",
          system: RESEARCH_SYSTEM(today()),
          prompt: recommendationResearchPrompt(brief),
          maxOutputTokens: TOKEN_BOUNDS.research.maxOutputTokens,
          signal,
        }),
      )
    : NONE;

  const synthesis = await tracked("recommendations.synthesis", record, () =>
    provider.generateStructured({
      operation: "recommendations.synthesis",
      system: "You produce structured, honest travel plans that follow every rule given.",
      prompt: recommendationSynthesisPrompt(brief, source ? research : null, args.ideas ?? []),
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
    researchMode: source?.mode ?? "none",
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
  researchMode: ResearchMode;
  itinerary: AiItinerary;
  validation: ItineraryValidation;
  sources: GroundedSource[];
  repaired: boolean;
};

export async function runItineraryPipeline(args: {
  provider: AiProvider;
  /** External research, or null for an explicitly ungrounded run. */
  research: ResearchSource | null;
  constraints: GroupConstraints;
  option: AiOption;
  record: RecordCall;
  signal?: AbortSignal;
}): Promise<ItineraryOutcome> {
  const { provider, constraints, option, record, signal } = args;
  const brief = toAiBrief(constraints);

  const source = args.research;
  const research: Research = source
    ? await tracked("itinerary.research", record, () =>
        source.research({
          operation: "itinerary.research",
          system: ITINERARY_RESEARCH_SYSTEM,
          prompt: itineraryResearchPrompt(brief, option),
          maxOutputTokens: TOKEN_BOUNDS.research.maxOutputTokens,
          signal,
        }),
      )
    : NONE;

  const prompt = itinerarySynthesisPrompt(brief, option, source ? research : null);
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

  return { researchMode: source?.mode ?? "none", itinerary: validation.cleaned, validation, sources: research.sources, repaired };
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

// ---------------------------------------------------------------------------
// Alternatives to a proposed change
// ---------------------------------------------------------------------------

/**
 * One structured, ungrounded call. The result is only a proposal: code
 * converts every operation, re-applies it to the current plan and re-checks
 * it against the group's constraints before anyone sees it.
 */
export async function runAlternativesPipeline(args: {
  provider: AiProvider;
  prompt: string;
  record: RecordCall;
  signal?: AbortSignal;
}): Promise<AiAlternatives> {
  const result = await tracked("alternatives.synthesis", args.record, () =>
    args.provider.generateStructured({
      operation: "alternatives.synthesis",
      system: "You suggest small, realistic changes to a group trip plan, following every rule given.",
      prompt: args.prompt,
      schema: aiAlternatives,
      maxOutputTokens: TOKEN_BOUNDS.alternatives.maxOutputTokens,
      signal: args.signal,
    }),
  );
  return result.data;
}
