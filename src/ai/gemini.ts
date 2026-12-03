import "server-only";
import { ApiError, FinishReason, GoogleGenAI, ThinkingLevel, type GenerateContentResponse } from "@google/genai";
import type { AiConfig } from "./config";
import { annotate, extractSources } from "./grounding";
import { toProviderJsonSchema } from "./json-schema";
import type { Usage } from "./pricing";
import {
  AiError,
  type AiProvider,
  type ResearchRequest,
  type ResearchResult,
  type StructuredRequest,
  type StructuredResult,
} from "./provider";

/**
 * Gemini adapter (Google Gen AI SDK).
 *
 * Capabilities verified against the configured model (gemini-3.8-flash) on
 * 2026-12-02 before this was written:
 *   - JSON-schema structured output: works.
 *   - Google Search grounding: works and returns grounding chunks.
 *   - Google Maps grounding: works and returns place chunks.
 *   - Search + structured output in ONE request: accepted, but the model
 *     did not search (no grounding metadata). So grounded research and
 *     structured synthesis are separate calls; see the planning pipeline.
 *
 * Bounds on every call: output tokens, thinking level, a request timeout,
 * a small number of attempts for transient errors (429/5xx), no automatic
 * continuation (which would silently re-bill), and an abort signal. Note
 * that aborting only stops waiting; the provider may still bill the call,
 * which is why spend is reserved up front.
 */

const RETRYABLE = [408, 429, 500, 502, 503, 504];

const THINKING: Record<AiConfig["thinkingLevel"], ThinkingLevel> = {
  MINIMAL: ThinkingLevel.MINIMAL,
  LOW: ThinkingLevel.LOW,
  MEDIUM: ThinkingLevel.MEDIUM,
  HIGH: ThinkingLevel.HIGH,
};

const BLOCKED: string[] = [
  FinishReason.SAFETY,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
  FinishReason.RECITATION,
];

function usageOf(response: GenerateContentResponse | undefined, startedAt: number, grounded: boolean): Usage {
  const u = response?.usageMetadata;
  const g = response?.candidates?.[0]?.groundingMetadata;
  const usedGrounding = grounded && ((g?.webSearchQueries?.length ?? 0) > 0 || (g?.groundingChunks?.length ?? 0) > 0);
  return {
    inputTokens: u?.promptTokenCount ?? 0,
    outputTokens: u?.candidatesTokenCount ?? 0,
    thinkingTokens: u?.thoughtsTokenCount ?? 0,
    toolPromptTokens: u?.toolUsePromptTokenCount ?? 0,
    groundedRequests: usedGrounding ? 1 : 0,
    latencyMs: Date.now() - startedAt,
  };
}

/** Maps SDK/network failures to safe categories. Never forwards provider text. */
export function classifyError(error: unknown, signal?: AbortSignal): AiError {
  if (error instanceof AiError) return error;
  if (signal?.aborted) {
    return signal.reason instanceof DOMException && signal.reason.name === "TimeoutError"
      ? new AiError("timeout", "The AI request timed out.")
      : new AiError("cancelled", "The AI request was cancelled.");
  }
  if (error instanceof ApiError) {
    if (error.status === 429) return new AiError("quota", "The AI provider's quota or rate limit was reached.");
    if (error.status === 401 || error.status === 403) return new AiError("not_configured", "The AI provider rejected the credentials.");
    if (error.status === 404) return new AiError("unavailable", "The configured AI model isn't available.");
    if (error.status === 400) return new AiError("unavailable", "The AI provider rejected the request.");
    if (error.status === 408 || error.status === 504) return new AiError("timeout", "The AI request timed out.");
    return new AiError("unavailable", "The AI provider is temporarily unavailable.");
  }
  if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError" || /timed? ?out/i.test(error.message))) {
    return new AiError("timeout", "The AI request timed out.");
  }
  return new AiError("unavailable", "The AI provider could not be reached.");
}

function checkFinish(response: GenerateContentResponse, usage: Usage) {
  if (response.promptFeedback?.blockReason) throw new AiError("blocked", "The AI provider declined the request.", usage);
  const reason = response.candidates?.[0]?.finishReason;
  if (reason && BLOCKED.includes(reason)) throw new AiError("blocked", "The AI provider declined the request.", usage);
  if (reason === FinishReason.MAX_TOKENS) {
    throw new AiError("malformed", "The AI response was cut off at the output limit.", usage);
  }
}

export class GeminiProvider implements AiProvider {
  readonly name = "gemini";
  readonly model: string;
  private readonly client: GoogleGenAI;
  private readonly config: AiConfig;

  constructor(config: AiConfig, client?: GoogleGenAI) {
    this.config = config;
    this.model = config.model;
    this.client =
      client ??
      new GoogleGenAI({
        apiKey: config.apiKey,
        httpOptions: {
          timeout: config.timeoutMs,
          retryOptions: {
            attempts: config.maxAttempts,
            initialDelay: 1,
            maxDelay: 4,
            httpStatusCodes: RETRYABLE,
          },
        },
      });
  }

  private baseConfig(maxOutputTokens: number, signal?: AbortSignal) {
    return {
      maxOutputTokens: Math.min(maxOutputTokens, this.config.maxOutputTokens),
      thinkingConfig: { thinkingLevel: THINKING[this.config.thinkingLevel] },
      automaticContinuation: false,
      abortSignal: signal,
    };
  }

  async research(request: ResearchRequest): Promise<ResearchResult> {
    const startedAt = Date.now();
    let response: GenerateContentResponse;
    try {
      response = await this.client.models.generateContent({
        model: this.model,
        contents: request.prompt,
        config: {
          ...this.baseConfig(request.maxOutputTokens, request.signal),
          systemInstruction: request.system,
          tools: [request.tool === "maps" ? { googleMaps: {} } : { googleSearch: {} }],
        },
      });
    } catch (error) {
      throw classifyError(error, request.signal);
    }
    const usage = usageOf(response, startedAt, true);
    checkFinish(response, usage);
    const text = response.text ?? "";
    if (!text.trim()) throw new AiError("malformed", "The AI research step returned no text.", usage);
    const metadata = response.candidates?.[0]?.groundingMetadata;
    const { sources, refByChunk } = extractSources(metadata?.groundingChunks);
    return {
      text: annotate(text, metadata?.groundingSupports, refByChunk),
      sources,
      queries: (metadata?.webSearchQueries ?? []).filter((q) => typeof q === "string").slice(0, 10),
      usage,
    };
  }

  async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const startedAt = Date.now();
    let response: GenerateContentResponse;
    try {
      response = await this.client.models.generateContent({
        model: this.model,
        contents: request.prompt,
        config: {
          ...this.baseConfig(request.maxOutputTokens, request.signal),
          systemInstruction: request.system,
          responseMimeType: "application/json",
          responseJsonSchema: toProviderJsonSchema(request.schema),
        },
      });
    } catch (error) {
      throw classifyError(error, request.signal);
    }
    const usage = usageOf(response, startedAt, false);
    checkFinish(response, usage);
    let json: unknown;
    try {
      json = JSON.parse(response.text ?? "");
    } catch {
      throw new AiError("malformed", "The AI response wasn't valid JSON.", usage);
    }
    const parsed = request.schema.safeParse(json);
    if (!parsed.success) {
      throw new AiError("malformed", "The AI response didn't match the expected structure.", usage);
    }
    return { data: parsed.data, usage };
  }
}

