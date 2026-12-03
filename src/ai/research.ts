import type { AiConfig } from "./config";
import type { AiProvider, ResearchRequest, ResearchResult } from "./provider";
import type { ResearchMode } from "@/domain/planning/research-mode";

/**
 * External research, kept separate from the AI generation provider.
 *
 * Gemini generates and reasons; a ResearchSource (if any) supplies outside
 * facts. Today the only implementation is Gemini's Google Search / Google
 * Maps grounding. Their terms only allow showing grounded results to the
 * person who asked and storing them for limited periods, which doesn't fit
 * one shared, persistent trip plan, so both are switched OFF by default
 * (AI_GROUNDING_SEARCH / AI_GROUNDING_MAPS). The implementation is kept for
 * future permitted uses or a provider whose terms allow collaborative,
 * persistent use (docs/research-provider-requirements.md).
 *
 * With no research source, planning runs in an explicit ungrounded mode:
 * Gemini plus traveler-provided information only, labeled as such. A
 * configured research source that fails is an error; planning never falls
 * back to ungrounded generation on its own.
 */

export type ResearchSource = {
  readonly mode: Exclude<ResearchMode, "none">;
  research(request: Omit<ResearchRequest, "tool">): Promise<ResearchResult>;
};

export function googleGrounding(provider: AiProvider, tool: "search" | "maps"): ResearchSource {
  return {
    mode: tool === "search" ? "google_search" : "google_maps",
    research: (request) => provider.research({ ...request, tool }),
  };
}

/** Which research each planning step uses, from server-side configuration only. */
export type PlanningResearch = { recommendations: ResearchSource | null; itinerary: ResearchSource | null };

export function planningResearch(provider: AiProvider, config: Pick<AiConfig, "grounding">): PlanningResearch {
  return {
    recommendations: config.grounding.search ? googleGrounding(provider, "search") : null,
    itinerary: config.grounding.maps ? googleGrounding(provider, "maps") : null,
  };
}

export const NO_RESEARCH: PlanningResearch = { recommendations: null, itinerary: null };
