import type { z } from "zod";
import type { Usage } from "./pricing";

/**
 * Provider-independent AI seam. Everything runs on the server.
 *
 * Two operations cover the planning pipeline:
 *   - `research`: free-text notes grounded in a retrieval tool (web search or
 *     maps). Sources come ONLY from the provider's grounding metadata, never
 *     from the model's text, and are numbered so later steps can cite them.
 *   - `generateStructured`: JSON constrained by a schema, then parsed with
 *     Zod. Anything that doesn't parse is rejected, never patched up.
 * AI output is a proposal; deterministic domain code validates it.
 */

export type GroundingTool = "search" | "maps";

export type GroundedSource = {
  ref: number;
  kind: "web" | "maps";
  title: string;
  url: string;
  /**
   * Research text the provider attributed to this source (grounding
   * supports). Used to check that citations match claims; not persisted.
   */
  excerpts?: string[];
};

export type ResearchRequest = {
  operation: string;
  system: string;
  prompt: string;
  tool: GroundingTool;
  maxOutputTokens: number;
  signal?: AbortSignal;
};

export type ResearchResult = {
  /** Notes, with [n] markers where the provider attributed text to source n. */
  text: string;
  sources: GroundedSource[];
  queries: string[];
  /** Google's Search Suggestions HTML (searchEntryPoint.renderedContent), shown unmodified. */
  searchEntryPoint: string | null;
  usage: Usage;
};

export type StructuredRequest<T> = {
  operation: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  maxOutputTokens: number;
  signal?: AbortSignal;
};

export type StructuredResult<T> = { data: T; usage: Usage };

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  research(request: ResearchRequest): Promise<ResearchResult>;
  generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>>;
}

export type AiErrorCode =
  | "disabled"
  | "not_configured"
  | "timeout"
  | "quota"
  | "unavailable"
  | "malformed"
  | "blocked"
  | "rejected"
  | "cancelled";

/**
 * Safe facts about a failure, for server logs only (never shown to users).
 * `providerMessage` is the provider's own error text with credentials
 * redacted and length capped; it never contains our prompt or its output.
 * `issues` are schema paths and codes only, never values.
 */
export type AiErrorDetail = {
  httpStatus?: number;
  providerStatus?: string;
  providerMessage?: string;
  finishReason?: string;
  blockReason?: string;
  issues?: string[];
  errorName?: string;
};

/**
 * A provider failure with a safe, user-presentable category. `message` never
 * contains provider responses or credentials. `usage` records tokens that
 * were consumed before the failure (e.g. a response that failed validation),
 * so spend is still accounted for.
 */
export class AiError extends Error {
  readonly code: AiErrorCode;
  readonly usage: Usage | null;
  readonly detail: AiErrorDetail;
  /** The pipeline operation that failed, set by the pipeline. */
  operation: string | null = null;
  constructor(code: AiErrorCode, message: string, usage: Usage | null = null, detail: AiErrorDetail = {}) {
    super(message);
    this.name = "AiError";
    this.code = code;
    this.usage = usage;
    this.detail = detail;
  }
}

export const AI_ERROR_COPY: Record<AiErrorCode, string> = {
  disabled: "AI planning is turned off right now. Everything else still works.",
  not_configured: "AI planning isn’t set up on this server yet. Everything else still works.",
  timeout: "The planner took too long to respond. Nothing was saved; try again in a minute.",
  quota: "The planner is at its usage limit right now. Try again later.",
  unavailable: "The planner is temporarily unavailable. Try again in a few minutes.",
  malformed: "The planner returned something we couldn’t use, so nothing was saved. Try again.",
  blocked: "The planner couldn’t complete this request. Try adjusting the trip details.",
  rejected: "The planner couldn’t process this request, so nothing was saved. This has been logged for the TripSync team.",
  cancelled: "The request was cancelled.",
};
