/**
 * Where a plan's outside facts came from, recorded with every generation.
 *
 *   none           – no external research: Gemini plus traveler-provided
 *                    information only. Owned by the trip; may be shared.
 *   google_search  – Gemini grounding with Google Search.
 *   google_maps    – Gemini grounding with Google Maps.
 *   legacy         – stored before the mode was recorded. Everything stored
 *                    before this field existed was grounded (Search for
 *                    getaways, Maps for itineraries).
 *
 * Google's grounding terms limit display to the end user who submitted the
 * prompt and limit storage, so grounded content (and anything derived from
 * it: summaries, cost lines, checks, place names) is never shown to the
 * group or used as input to new plans. Relabeling or transforming it
 * doesn't change that.
 */

export const RESEARCH_MODES = ["none", "google_search", "google_maps"] as const;
export type ResearchMode = (typeof RESEARCH_MODES)[number];

export function researchModeOf(value: unknown): ResearchMode | "legacy" {
  return typeof value === "string" && (RESEARCH_MODES as readonly string[]).includes(value)
    ? (value as ResearchMode)
    : "legacy";
}

/** Whether content may be displayed to the whole trip and built upon. */
export const isShareable = (mode: ResearchMode | "legacy") => mode === "none";
