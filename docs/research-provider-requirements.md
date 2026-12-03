# External research: current state, requirements and cleanup plan

_Reviewed 2026-12-03. Not legal advice; confirm terms with the provider before relying on them._

## Why Google grounding is off for shared planning

TripSync keeps **one persistent, authoritative plan shared by every trip member**. The
[Gemini API Additional Terms](https://ai.google.dev/gemini-api/terms) (effective 2026-03-23;
now served at aistudio.google.com/docs/terms) restrict grounded content in ways that don't fit:

| | Grounding with Google Search | Grounding with Google Maps |
|---|---|---|
| Who may see it | "only display the Grounded Results with the associated Search Suggestion(s) to the end user who submitted the prompt" | Display to "the end user who initiated the prompt" |
| Storage | No caching, except up to **2 years** in that end user's chat history (for that user to view it), for display evaluation, or briefly to resubmit in a follow-up prompt | Up to **90 days** for display evaluation, or **6 months** in that end user's chat history |
| Display | Unmodified, nothing interspersed; Search Suggestions shown with results | Sources immediately after the content they support, viewable within one interaction; "Google Maps" text unmodified (`translate="no"`) |
| Other | No building an index from links; no click tracking of results/suggestions | No scraping, exporting or training on Google Maps Data. Place IDs: not addressed in the terms or docs |

Attribution doesn't lift these limits, and neither does summarizing, transforming or
relabeling grounded content (option text, cost lines and checks derived from grounded research
are treated as restricted too).

## What the app does now

- **Grounding is off by default** (`AI_GROUNDING_SEARCH`, `AI_GROUNDING_MAPS`). The implementation
  is kept behind a research seam (`src/ai/research.ts`) for future permitted use.
- **Ungrounded planning is explicit.** Gemini uses only the anonymized brief from travelers'
  check-ins. The prompt forbids current prices, availability, schedules, hours and verification
  claims, and every cost is an indicative estimate or unknown. Code enforces the same: no sources
  means no citations, and costs are never "source_supported". Pages label the results
  "AI-generated suggestions, not researched".
- **No silent fallback.** If a research source is configured and fails, the run fails. The mode
  comes only from configuration.
- **Every stored output records `researchMode`.** Only `none` is shown to the group or used as
  input to new plans. Anything else, including all content stored before this field existed
  ("legacy"), is withheld:
  - in the app (`src/server/planning/queries.ts`);
  - in the database (RLS on a `shareable` column), by migration
    `20261205000000_grounding_restrictions` (applied 2026-12-03). It also stops
    `select_trip_option` from selecting non-shareable options.
- Budget math, hard constraints, privacy redaction and usage accounting are unchanged.

## Existing grounded data (hosted, read-only inventory on 2026-12-03)

Every stored planning row is legacy grounded content. The Search-grounded rows are the getaway
options; the Maps-grounded rows are the itineraries.

| Table | Rows | Grounded / legacy |
|---|---|---|
| recommendation_sets | 3 | 3 |
| recommendation_options | 6 | 6 |
| itineraries | 2 | 2 |
| itinerary_items | 30 | 30 |
| plan_cost_items | 44 | 44 |
| plan_sources | 97 (30 Google Maps) | 97 |

This covers 3 trips: Winter Break Trip, Weekend Escape and the synthetic verification trip. The
earliest storage limit is about 2027-06 (6 months for Maps-derived content); the 90-day
display-evaluation limit doesn't apply, because that isn't what this storage was for.

**Not grounded content, so kept as-is:** trips, memberships, invitations, check-ins (traveler
inputs), `trip_selections` (the organizer's decision; it stores only an option id),
`ai_generation_requests` and `ai_usage_events` (status, error codes, token counts and costs).

### Cleanup (done 2026-12-03, with approval)

Applied as planned: the migration, then an atomic delete of exactly the rows above (182 planning
rows, plus 2 `trip_selections` that cascaded) with guards that aborted on any change in scope or
in preserved tables. Afterwards 0 restricted rows remained. Trips, memberships, check-ins,
invitations, profiles, generation requests and usage events were unchanged, and members' own
API sessions confirmed they couldn't read or select restricted content. The selections couldn't
be kept, because a selection is only a reference to a grounded option.

The plan as approved:

1. Apply migration `20261205000000_grounding_restrictions`. Members can no longer
   read grounded rows through the API, even directly.
2. After that, delete the grounded content rows in one transaction:
   - `plan_sources`, `plan_cost_items` and `itinerary_items` belonging to those sets/itineraries;
   - `itineraries` and `recommendation_options` where not shareable;
   - `recommendation_sets` where not shareable;
   - `trip_selections` pointing at those options are removed automatically (`on delete cascade`).
     To keep that decision on record, save it to decision history before deleting.

   Keep `ai_generation_requests`/`ai_usage_events` (accounting). Check the cascade/foreign-key
   behavior with a dry run that reports row counts per table first, the same way as the privacy
   cleanup.
3. Organizers regenerate getaway options and itineraries in ungrounded mode when they're ready.
   Nothing is regenerated automatically.

## Requirements for a future research provider

A provider can back shared planning only if its terms and capabilities allow all of these:

1. **Collaborative display:** results may be shown to every member of a trip (a group of end users
   the requester invited), not only the person who triggered the request.
2. **Persistent storage** for the life of the trip, or a clearly documented retention period with
   deletion we can implement. Specifically, it must allow storing derived content (summaries, cost
   estimates, itineraries).
3. **Stable identifiers** (place IDs or similar) that may be stored indefinitely, so stored plans
   can be refreshed rather than re-researched.
4. **Attribution requirements** we can meet in a shared plan: per-item attribution and logos,
   with no requirement to show content unmodified or with no other content around it.
5. **Structured data** with timestamps: prices with currency and date, availability with a
   retrieved-at time, opening hours and accessibility attributes where available, so "verified"
   can mean something concrete.
6. **Commercial terms** compatible with a student product: per-request pricing within the spend
   limits, server-side keys, no end-user login, and use in the regions we serve.
7. **Privacy:** no training on our requests, data-processing terms, and no need to send personal
   data (the anonymized brief is enough).
8. **Fit with the code:** implements `ResearchSource` (`src/ai/research.ts`) and returns sources
   whose content can be checked against claims (`supportingRefs`), with its own `researchMode`
   value, and shareable only once its terms are confirmed.

Candidates to evaluate (not purchased or configured): licensed places/travel data APIs whose
terms explicitly allow storing place identifiers and showing data to multiple users of one
application, and booking or fare providers for verified prices.

## Pricing and tier (spend protection)

- **Paid tier:** Google's pricing page lists grounding as "Not available" on the free tier, and
  this project's grounded calls returned grounding metadata, so the key is on paid-tier
  processing (where prompts and responses aren't used to improve Google's products). To confirm
  directly, check the **Plan** column for the project at aistudio.google.com/api-keys, or
  "Billing Tier" on the Projects page.
- **Gemini 3.8 Flash, paid Standard:** $0.75 input / $3.75 output (including thinking) per 1M tokens
  until 2026-12-31, then **$1.50 / $7.50**. The defaults now use the 2027 prices (previously
  $1 / $6, which would understate from January).
- **Grounding:** billed **per search query** at $14 per 1,000 (after 5,000 free per month, shared
  across Gemini 3+ models). It was previously modeled as $0.035 per grounded request, which
  understates calls that run several queries. It's now $0.014 per query, reserving 10 queries per
  grounded call.
