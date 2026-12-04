@AGENTS.md

# TripSync V2

Affordable group escapes, intelligently planned together. An AI-native collaborative
trip-planning hub for budget-conscious college students planning short group getaways.
Flagship: **Trip HQ** with continuous group constraint reconciliation.

## Product principles (non-negotiable)

- **AI-native, not chat-first.** No chatbot UI. AI runs server-side and shows up as
  recommendations, reconciliation, conflict detection, compromises, and structured plans.
  Collect input through the structured check-in quiz, never prompt engineering.
- **AI proposes; code decides.** AI output is validated with Zod and treated as a proposal.
  Deterministic code owns budget math, constraint validation, authorization, proposal and
  approval rules, authoritative itinerary updates, and decision history.
- **Never fabricate** prices, availability, reservations, confirmations, or traction. Every cost
  carries a confidence: `estimated | verified | unavailable | confirmed` (`src/domain/money.ts`).
  Illustrative UI must be labeled as such.
- **Privacy.** Individual budgets and sensitive needs stay private unless shared. Group
  summaries say whether a plan fits, not whose limit it hit. Never silently override a hard
  constraint.
- **Graceful without AI.** Non-AI features must keep working when no AI provider is configured.
- **Focus.** Community Hub (`/community`) and My World (`/my-world`) are interactive *previews*
  built on typed sample data (`src/content/samples`): clearly labeled, no backend, preview state in
  localStorage only. Booking/payments and the on-trip concierge stay "Coming later". Prefer one
  working end-to-end flow over breadth.

## Engineering

- Next.js 16 App Router (Cache Components on — runtime reads like `cookies()` must sit
  behind `<Suspense>`; middleware is `src/proxy.ts`), React 19, strict TypeScript,
  Tailwind v4, pnpm, Supabase (Postgres + Auth + RLS), Zod. Deployed on Vercel.
- Modular monolith. Module boundaries:
  - `src/app` — routes and server entry points only; keep thin.
  - `src/components/{ui,layout,landing,...}` — presentation.
  - `src/domain` — pure business logic and types (no I/O, no framework imports): check-in
    schema/steps, Group Sync reconciliation, trip stage. Unit-tested.
  - `src/server` — application services (`server-only`): auth (`getCurrentUser` via
    `getClaims`), trips, invitations, check-ins. Run as the signed-in user so RLS applies;
    validate rows with Zod at the boundary. Server Actions in `src/app/**/actions.ts` stay thin
    and re-validate every argument.
  - `src/lib/supabase` — DB/auth clients; `src/lib/env.ts` — validated env.
  - `src/ai` — provider seam (`provider.ts`), Gemini adapter, prompts, and the planning pipeline:
    [research, only if configured] → structured-output call → domain validation. External research
    is a separate seam (`research.ts`); Google Search/Maps grounding is OFF by default
    (`AI_GROUNDING_SEARCH`/`AI_GROUNDING_MAPS`) because its terms limit display to the requester and
    limit storage. Ungrounded runs are explicit and labeled; never fall back silently. Every stored
    output records `researchMode`; only `none` may be shown to the group or built on
    (`research-mode.ts`, `queries.ts`, RLS `shareable`). When grounding is used:
    (Verified: the configured model does not search when grounding and a response schema are
    combined in one request.) Sources come only from grounding metadata; the model cites them by
    number. The provider schema is shape-only (`src/ai/json-schema.ts`): array limits, numeric
    bounds and formats make Gemini reject it (400 "too many states"), so limits go in the prompt and
    Zod enforces them. `gemini-3.8-flash` rejects thinking level MINIMAL. Every call sets output/thinking bounds, a timeout, ≤2 attempts and
    `automaticContinuation: false`. Errors map to safe `AiError` codes; never surface provider text.
  - `src/server/planning` — paid-AI orchestration. Order is fixed: authorize organizer → AI
    available → readiness (partial group needs explicit confirmation) → deterministic blockers
    (no AI call) → `ai_begin_generation` reservation/limits → pipeline → atomic save. Uses the
    server-only admin client (`SUPABASE_SECRET_KEY`) only after authorization, and only for the
    service_role planning functions. Never trigger AI on render, refresh or background work.
  - `src/domain/proposals` + `src/server/collaboration` — group decisions: proposals are
    structured change ops evaluated deterministically (`reconcile.ts`, conflict codes with
    app-authored copy); applying needs every member's approval, the current version and unchanged
    inputs (`apply_change_proposal`). AI alternatives (`src/server/planning/alternatives.ts`) are
    one ungrounded call per proposal, re-checked in code and stored only as suggestions.
  - `src/integrations` — external travel data (when added).
  - `supabase/migrations` — SQL migrations; every table gets explicit least-privilege GRANTs
    (auto-grants are off) plus RLS. Never edit an applied migration; add a new one.
    Cross-traveler reads and atomic writes go through reviewed `SECURITY DEFINER` functions
    (empty `search_path`, caller from `auth.uid()`, membership checked inside, minimal output).
    RLS policies only reference the caller's own `trip_members` rows (no recursion).
  - `supabase/tests` — PGlite-based authorization tests that run the real migrations.
- Money is integer cents. Totals are computed in `src/domain`, never by AI. A plan is never
  called affordable while material costs are unknown; hard budgets are ceilings, soft budgets
  targets (`SOFT_BUDGET_STRETCH`). Display estimates rounded (`roundEstimate`).
- AI sees only `toAiBrief` (anonymous; binding budget limits only). Members see only
  `toGroupView` and budget-fit wording that never says whose limit was hit.
- Private traveler data (budget, dietary/accessibility needs, departure city, notes) is never
  returned per traveler to other members — only unlinked aggregates; budgets only as a coarse
  band once ≥3 exist (`get_group_sync_inputs`).
- With Cache Components, anything reading cookies/params/searchParams renders inside
  `<Suspense>`; pages are a static shell + streamed content.
- Secrets (service-role key, AI keys) are server-only: never `NEXT_PUBLIC_`, import
  `server-only` in modules that use them. Authorize on the server even with RLS.
- Design tokens live in `src/app/globals.css` (`@theme`). Use them, not raw hex. Brand "Every trip,
  in sync." ("Window Seat"): warm ivory paper, deep navy, sky blue and sunrise peach, with lavender
  as the action accent; semantic status tokens (success/amber/coral). Instrument Serif (`font-cinema`)
  for large headlines only, Fraunces (`font-display`) for section headings, Inter for the interface;
  the `board` utility is the departure-board label. Buttons are `rounded-lg`, not pills. Sample
  content always carries `SampleLabel`. Photos come only from the eye-verified `LIBRARY` in
  `src/content/photos.ts` or the credited local files in `src/content/credits.ts` (hero video, Pexels;
  two Wikimedia Commons photos), all listed on `/credits`.
- Copy: plain, specific and short. No em dashes in user-facing text, no marketing buzzwords, no
  unmeasured claims; keep privacy, sample and estimate disclosures intact.
  Respect reduced motion; keep navigation minimal.
- Don't add dependencies or infrastructure without a clear need.

## Commands

`pnpm dev` · `pnpm build` · `pnpm lint` · `pnpm typecheck` · `pnpm test` (domain + DB authz) ·
`pnpm check` (all). `pnpm ai:eval` is a live, billable model comparison (needs
`AI_EVAL_LIVE=1`); default tests never call a paid API (use `src/test/mock-provider.ts`). Migrations: `pnpm supabase migration list --remote`, `pnpm supabase db push --remote`
(only with explicit approval; never `supabase config push`). `/dev/check-in-preview` (dev only)
renders the wizard with in-memory actions; `/dev/itinerary-preview` (dev only, `ITINERARY_PREVIEW_FILE`) renders a saved generation with the real itinerary components.
