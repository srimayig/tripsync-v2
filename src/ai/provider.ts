import "server-only";
import type { z } from "zod";

/**
 * Replaceable, server-side AI provider seam. No model is chosen yet.
 *
 * Every AI task requests structured output and is validated against a Zod
 * schema before use. AI output is a *proposal*: deterministic domain code
 * decides whether and how it changes authoritative trip state.
 */
export type AiTask =
  | "group_synthesis"
  | "getaway_recommendation"
  | "itinerary_generation"
  | "alternative_generation"
  | "compromise_generation"
  | "trip_briefing";

export interface StructuredRequest<T> {
  task: AiTask;
  system: string;
  input: unknown;
  schema: z.ZodType<T>;
}

export interface AiProvider {
  readonly name: string;
  generateStructured<T>(request: StructuredRequest<T>): Promise<T>;
}

export class AiUnavailableError extends Error {
  constructor(message = "AI provider is not configured.") {
    super(message);
    this.name = "AiUnavailableError";
  }
}

export function isAiConfigured(): boolean {
  return Boolean(process.env.AI_PROVIDER && process.env.AI_API_KEY);
}

/**
 * Returns the configured provider. Callers must handle AiUnavailableError so
 * that non-AI functionality keeps working without a provider.
 */
export function getAiProvider(): AiProvider {
  throw new AiUnavailableError();
}
