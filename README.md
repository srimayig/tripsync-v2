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
  components/
    ui/                design-system primitives (Button, Container, Pill…)
    layout/            header, footer, logo
    landing/           landing page sections
  content/             static content (photo registry)
  components/check-in/ adaptive check-in wizard and controls
  components/trip-hq/  Group Sync panel, empty states
  components/planning/ getaway cards, cost tables, checks, sources, planning buttons
  domain/              pure business logic: check-in schema/steps, Group Sync, trip stage, money
    planning/          readiness, group constraints, costs, AI output schemas, validation, freshness
  server/              application services (auth, trips, invitations, check-ins)
    planning/          AI planning orchestration, trusted store, read models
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
