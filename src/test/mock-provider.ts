import { AiError, type AiProvider, type GroundedSource, type ResearchRequest, type StructuredRequest } from "@/ai/provider";
import { EMPTY_USAGE, type Usage } from "@/ai/pricing";

/**
 * A scripted AiProvider for tests and offline evals. Makes no network calls.
 * Each structured call takes the next queued response (validated with the
 * request's schema, like a real provider) or throws a queued error.
 */

export const USAGE: Usage = { ...EMPTY_USAGE, inputTokens: 1_000, outputTokens: 500, thinkingTokens: 200, latencyMs: 5 };

export const SOURCES: GroundedSource[] = [
  {
    ref: 1,
    kind: "web",
    title: "Tahoe trip guide",
    url: "https://example.com/tahoe",
    excerpts: ["The Eagle Lake hike is a short climb; the drive from the Bay Area via I-80 takes about 3 hours."],
  },
  {
    ref: 2,
    kind: "web",
    title: "Cabin rentals",
    url: "https://example.com/cabins",
    excerpts: ["A 3-bedroom cabin near Emerald Bay overlook rents for about $300 a night."],
  },
];

type Step = { data: unknown } | { error: AiError };

export class MockProvider implements AiProvider {
  readonly name = "mock";
  readonly model = "mock-model";
  readonly calls: { kind: "research" | "structured"; operation: string; prompt: string }[] = [];
  private queue: Step[] = [];
  constructor(
    private readonly research_: { text: string; sources: GroundedSource[] } | AiError = { text: "Notes [1] [2]", sources: SOURCES },
  ) {}

  respond(...data: unknown[]) {
    this.queue.push(...data.map((d) => ({ data: d })));
    return this;
  }
  fail(error: AiError) {
    this.queue.push({ error });
    return this;
  }

  async research(r: ResearchRequest) {
    this.calls.push({ kind: "research", operation: r.operation, prompt: r.prompt });
    if (this.research_ instanceof AiError) throw this.research_;
    return { ...this.research_, queries: ["tahoe cabins"], searchEntryPoint: null, usage: { ...USAGE, groundedRequests: 1 } };
  }

  async generateStructured<T>(r: StructuredRequest<T>) {
    this.calls.push({ kind: "structured", operation: r.operation, prompt: r.prompt });
    const step = this.queue.shift();
    if (!step) throw new Error("MockProvider: no response queued");
    if ("error" in step) throw step.error;
    const parsed = r.schema.safeParse(step.data);
    if (!parsed.success) throw new AiError("malformed", "Mock response didn't match the schema.", USAGE);
    return { data: parsed.data, usage: USAGE };
  }
}
