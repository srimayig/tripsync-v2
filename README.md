# TripSync

Affordable group escapes, intelligently planned together. Built for the UC Berkeley SCET
Challenge Lab. Product and engineering principles live in [`CLAUDE.md`](./CLAUDE.md).

## Stack

Next.js 16 (App Router, Cache Components) · React 19 · strict TypeScript · Tailwind CSS v4 ·
Supabase (Postgres, Auth, RLS) · Zod · pnpm · Vercel

## Run locally

Requires Node 20.9+ and pnpm 9.

```bash
pnpm install
cp .env.example .env.local   # optional until Supabase is set up
pnpm dev                     # http://localhost:3000
```

| Command          | What it does                       |
| ---------------- | ---------------------------------- |
| `pnpm dev`       | Dev server                         |
| `pnpm lint`      | ESLint                             |
| `pnpm typecheck` | TypeScript, no emit                |
| `pnpm build`     | Production build                   |
| `pnpm test`      | Domain unit tests + DB authorization tests (PGlite) |
| `pnpm check`     | Lint + typecheck + tests + build   |
| `pnpm ai:eval`   | **Live, billable** model comparison; does nothing unless `AI_EVAL_LIVE=1` |
| `pnpm beta:add-user <email> "<Name>"` | **Admin only.** Creates a confirmed beta account and prints a one-time password (`--reset` gives an existing account a new one). Uses the secret key in `.env.local`; sends no email. |

### Closed beta

Public sign-up is off. The app only offers sign-in, and the hosted Supabase project has
"Allow new users to sign up" turned off (Authentication → Sign In / Providers), which also blocks
direct API sign-ups. `supabase/config.jsonc` mirrors this for local use (`enable_signup: false`);
never `supabase config push`. Accounts are created by an administrator with `pnpm beta:add-user`;
share the printed password privately. Invite links still work for anyone with an account.

`GET /api/health` reports whether Supabase is configured and the AI state (`ready`, `disabled`,
`not_configured`, `misconfigured`), never values and not whether the provider works.

## Structure

```
src/
  app/                 routes and server entry points (thin)
    api/health/        deployment check
    login/, auth/callback/   email + password auth, email-confirmation callback
    plan/              create a trip
    trips/             my trips; [tripId]/(hq)/ Trip HQ tabs; [tripId]/check-in/ the quiz
    invite/[token]/    invitation preview + join
    account/           signed-in account page
    community/         Community Hub: interactive preview (sample data)
    my-world/          My World passport, map and albums: interactive preview (sample data)
  components/
    ui/                design-system primitives (Button, Container, Pill…)
    layout/            header, footer, logo
    landing/           landing page sections
    community/, my-world/, preview/   preview UIs (filtering, drawer, map, gallery, localStorage set)
  content/             photo library (eye-verified Unsplash ids) and samples/ (typed sample data + tests)
  components/check-in/ adaptive check-in wizard and controls
  components/trip-hq/  Group Sync panel, empty states
  components/planning/ getaway cards, cost tables, checks, sources, planning buttons
  components/decisions/ vote, proposals, impact, approvals, history; inspiration/, tasks/
  domain/              pure business logic: check-in schema/steps, Group Sync, trip stage, money
    planning/          readiness, group constraints, costs, AI output schemas, validation, freshness
    decisions/         vote outcomes and approval policy
    proposals/         structured changes, deterministic reconciliation, AI-op conversion
    inspiration/       link validation and normalization (never fetched)
  server/              application services (auth, trips, invitations, check-ins)
    planning/          AI planning orchestration (incl. alternatives), trusted store, read models
    collaboration/     proposals, live re-evaluation, applying versions
  ai/                  provider seam, Gemini adapter, prompts, research → synthesis pipeline, pricing
  evals/               synthetic scenarios + scoring; live comparison is opt-in (pnpm ai:eval)
  lib/
    env.ts             Zod-validated environment
    supabase/          browser, server, proxy and server-only admin (secret key) clients
  proxy.ts             refreshes Supabase session cookies (Next 16 "middleware")
supabase/migrations/   SQL migrations, explicit grants + RLS on every table
supabase/tests/        authorization tests that run the real migrations in PGlite
```

## Environment

See [`.env.example`](./.env.example). Only `NEXT_PUBLIC_*` values reach the browser. Never put
the Supabase secret/service-role key or AI keys in a `NEXT_PUBLIC_` variable.

## AI planning

Organizers press **Explore group getaways** (Getaways tab) to get up to three options, choose one
to develop, then **Build the itinerary**. Nothing calls the AI on page load. Each run:
authorizes the organizer → checks readiness (explicit confirmation for a partial group) →
detects hard-constraint conflicts deterministically (no AI call) → reserves worst-case
estimated spend atomically in Postgres (per-user, per-trip, app-wide and daily-spend limits;
one run per trip at a time) → structured generation → deterministic validation (budgets
checked privately, costs computed in code) → atomic save. External research (Google Search /
Maps grounding) is off by default because its terms don't permit shared, persistent display;
plans are labeled as AI-generated suggestions with indicative costs. Grounded or legacy
content is withheld from the group (app and RLS). See `docs/research-provider-requirements.md`.

Requires `AI_*` settings and `SUPABASE_SECRET_KEY` (see `.env.example`), plus the
`20261204000000_planning` and `20261205000000_grounding_restrictions` migrations. `AI_ENABLED=false` is the kill switch. Spend figures are
estimates from configured prices, not a billing cap; set a budget alert in Google Cloud too.
Model comparisons: `docs/ai-eval-rubric.md`.

## Deciding together (Milestone 4)

Needs the `20261206000000_collaboration` migration. Until it's applied, Getaways falls back to the
organizer choosing directly, and the Inspiration and Bookings & Tasks tabs say they aren't set up.

- **Destination vote** (Getaways): the organizer opens a vote on the current options. Members vote
  or abstain and can change their vote until it closes. Ballots are secret: members see who
  responded, never what they chose. Results count everyone on the trip, so silence is never a
  yes, and a majority is never called unanimous. New options supersede an open vote. After it
  closes, the organizer develops a leading option and breaks any tie between the leaders.
- **Proposals** (Decisions, or the links on each itinerary item and day): structured changes
  (replace, add or remove an item; change or remove a cost estimate) against one plan version.
  `src/domain/proposals` applies the change to a copy of the plan and checks it against everyone's
  constraints: firm and preferred budgets, unknown costs, buffer, pace, travel mode and time, stay
  type, dietary and accessibility needs, and who hasn't checked in. Conflicts use fixed codes with
  app-written wording that never says whose limit was hit or by how much. Open proposals are
  re-checked on every view, so a changed check-in shows up immediately (no AI involved). Creating a
  proposal is limited to 20 per member per day, which limits probing of private budgets.
- **Approval and versions**: a change is applied only when every current member approves, the plan
  is still on the same version, the group's inputs haven't changed, and no firm constraint is
  broken. It's applied in one transaction as a new version (older versions are kept), totals are
  recomputed by code, and older proposals are closed so they can't overwrite newer plans. Final plan
  approval also needs every member, plus everyone the organizer expects to join. It goes through
  the server, which re-checks the plan against everyone's current constraints and refuses approval
  while a firm budget is exceeded or a plan check failed. Members can't call the database function
  directly (service_role only). Each response is tied to the group's members and check-ins at the
  time, so any change makes earlier approvals stale. "Approved" means everyone agreed; it doesn't
  mean costs are verified, and unknown costs are still shown as unknown.
- **AI alternatives** ("Always a plan B"): on an open proposal, a member can ask for compatible,
  cheaper or rebalanced alternatives. This is an explicit, confirmed click, offered once per
  proposal. It makes one ungrounded structured Gemini call behind the same authorization,
  reservation and daily limits as planning. The prompt contains no budget thresholds, only costs members
  already see. Each suggestion is converted to structured operations
  and re-checked in code, and suggestions that still conflict are set aside. Survivors are stored
  as labeled AI suggestions, and adopting one makes it a normal proposal.
- **Inspiration**: members share https links (TikTok, Instagram, YouTube or web), which are never
  fetched, previewed or analyzed. Members mark interest, and an item's author can choose to use it
  in planning: its typed text (no link, no author) goes to the recommendations prompt as fenced,
  untrusted data. Any member can propose adding an idea to the itinerary.
- **Bookings & Tasks**: tasks with an assignee, status, a link a traveler adds, and an amount they
  report. Reported amounts stay unverified until the traveler marks them confirmed. TripSync never
  books anything.

Reusable traveler preferences (dates, budgets and departure city are asked per trip) already exist
from the check-in: "Remember my travel style for next time" saves them privately and prefills the next check-in.

Budget privacy, its mitigations and the inference risks that remain: [`docs/budget-privacy.md`](./docs/budget-privacy.md).

## Brand and previews (Milestone 5)

**Every trip, in sync.** Plan a getaway with friends: everyone checks in, TripSync finds trips that work
for the whole group, and you decide together. Tokens and rationale: `src/app/globals.css`.

The design pass after Milestone 5 ("Window Seat") added a full-bleed hero with a silent travel montage
(poster fallback, pause control, reduced-motion aware), a decorative split-flap board labeled "Not
flight info", an editorial Community layout, and a passport-booklet and scrapbook My World. Credits
for local media are on `/credits`.

- **Real:** landing, sign-in, My Trips dashboard (check-ins and proposals awaiting you come from real
  data), Account, trip creation, check-in, and every Trip HQ tab.
- **Preview (sample data, labeled):** Community Hub (category filter, search, detail drawer, saved ideas
  in localStorage) and My World (zoomable Natural Earth map, passport stats and stamps derived from
  the sample trips, albums with a keyboard-accessible viewer, wishlist). "Make it yours" opens the real
  new-trip form via `/plan?from=<sample id>`, which accepts only known sample ids and prefills only the
  destination. Nothing is created until the user submits.
- **Map:** `d3-geo` + `topojson-client` + `world-atlas` (all ISC; shapes from Natural Earth, public
  domain). Bundled with the page, so there is no map service, API key or network call.
- **Video:** `public/video`, five Pexels clips (Pexels License) cut into a 19-second silent loop, 720p
  for phones and 1080p otherwise. Credited in `src/content/credits.ts`.
- **Photos:** Unsplash (Unsplash License) via `images.unsplash.com`, plus two Wikimedia Commons photos
  (CC BY / CC BY-SA, credited on the page and on `/credits`); each id was checked by eye, and alt
  text describes only what is visible. Sample photos are never presented as users' own.
