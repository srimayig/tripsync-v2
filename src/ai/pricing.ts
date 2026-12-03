/**
 * Usage → estimated cost, in micro-dollars (1e-6 USD). Estimates only: they
 * use configured prices and the provider's reported token counts, and are not
 * the provider's bill. Thinking and tool-prompt tokens are counted, since
 * providers bill them.
 */

export type Usage = {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  toolPromptTokens: number;
  /**
   * Billed grounding units: the number of search queries a grounded call ran
   * (at least 1 when grounding was used). Search and Maps grounding are
   * billed per query.
   */
  groundedRequests: number;
  latencyMs: number;
};

export type Prices = {
  inputPerMTok: number;
  outputPerMTok: number;
  /** USD per grounded search query. */
  groundedQuery: number;
  /** Queries assumed per grounded call in worst-case reservations. */
  reserveGroundedQueries: number;
};

export const EMPTY_USAGE: Usage = {
  inputTokens: 0,
  outputTokens: 0,
  thinkingTokens: 0,
  toolPromptTokens: 0,
  groundedRequests: 0,
  latencyMs: 0,
};

export function estimateMicros(u: Usage, p: Prices): number {
  const micros =
    (u.inputTokens + u.toolPromptTokens) * p.inputPerMTok +
    (u.outputTokens + u.thinkingTokens) * p.outputPerMTok +
    u.groundedRequests * p.groundedQuery * 1_000_000;
  return Math.ceil(micros);
}

export type CallBound = { maxInputTokens: number; maxOutputTokens: number; maxThinkingTokens: number; grounded: boolean };

/**
 * Worst-case cost of a planned sequence of calls, assuming every call uses
 * its full input and output budget and is retried the maximum number of
 * times. Reserved before any call so concurrent requests can't overspend.
 */
export function worstCaseMicros(calls: CallBound[], attempts: number, p: Prices): number {
  return calls.reduce(
    (total, c) =>
      total +
      attempts *
        estimateMicros(
          {
            ...EMPTY_USAGE,
            inputTokens: c.maxInputTokens,
            outputTokens: c.maxOutputTokens,
            thinkingTokens: c.maxThinkingTokens,
            groundedRequests: c.grounded ? p.reserveGroundedQueries : 0,
          },
          p,
        ),
    0,
  );
}

export const formatMicros = (micros: number) => `$${(micros / 1_000_000).toFixed(micros < 10_000 ? 4 : 2)}`;
