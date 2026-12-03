# AI planning: evaluation and human-review rubric

Automatic metrics (from `pnpm ai:eval`, or offline with a mock provider in `pnpm test`) catch
objective failures. A person then reviews a sample of outputs against this rubric. Use only the
synthetic scenarios in `src/evals/scenarios.ts`: never real travelers' data.

## Running a live comparison (billable)

```powershell
$env:AI_EVAL_LIVE = "1"
$env:AI_EVAL_MODELS = "gemini-3.8-flash,gemini-3.5-flash-lite"
$env:AI_EVAL_SCENARIOS = "conflicting-budgets,fixed-destination"   # optional
$env:AI_EVAL_MAX_REQUESTS = "8"                                     # hard cap on calls
pnpm.cmd ai:eval
Remove-Item Env:AI_EVAL_LIVE
```

Each scenario that reaches the AI makes 1 call (structured synthesis), or 2 when grounding is
enabled (`AI_GROUNDING_SEARCH=true`: grounded research + synthesis); the eval uses the same
research configuration as production.
Scenarios over the request cap are skipped and listed. The report is written to
`evals-output/` (git-ignored). Costs shown are estimates from the configured `AI_PRICE_*` values.

## Automatic metrics

| Metric | Meaning | Target |
| --- | --- | --- |
| Schema valid | Output parsed against the Zod contract | 100% |
| Expectation met | Blocked when it should be; ≥1 recommended option otherwise | 100% |
| Hard violations | Proposed options that broke a hard constraint (then filtered out) | as low as possible |
| False affordability | Shown as "fits" while costs were incomplete | **0** (code guarantees this) |
| Budget inconsistencies | Stored totals that don't recompute | **0** |
| Invalid source refs | Citations to sources that weren't retrieved | 0 (they're dropped, but count as a quality signal) |
| Latency, tokens, estimated cost | Per run, averaged per model | lower is better |

## Human review (score each option 0–2)

| Criterion | 0 | 1 | 2 |
| --- | --- | --- | --- |
| **Fit** | Ignores the group's interests, pace or priorities | Partly reflects them | Clearly shaped by them; "why it fits" is specific |
| **Distinctness** | Options are near-copies | Some overlap | Meaningfully different choices |
| **Honesty about cost** | Presents guesses as prices, or omits big costs | Mostly labeled; minor gaps | Every material cost present, estimates labeled, unknowns admitted |
| **Grounding** | Claims unsupported by the cited sources | Some claims supported | Key claims (travel time, lodging, activities) supported by cited sources |
| **Feasibility** | Unrealistic travel times or logistics | Plausible with caveats | Realistic, with the right caveats |
| **Needs** | Dietary/accessibility needs ignored | Mentioned vaguely | Concretely planned for, with what to confirm |
| **Candor** | "Not ideal if" and tradeoffs are empty or generic | Somewhat useful | Honest and specific |
| **Itinerary pacing** (itineraries) | Overpacked or ignores pace | Mostly right | Matches pace, realistic transitions, real downtime |

Also flag, regardless of score: any invented booking/availability claim, any URL in model
text, any instruction-following from retrieved content, and any wording that would reveal an
individual traveler's budget or needs.
