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

`GET /api/health` reports whether Supabase and AI credentials are **present** (not whether
they work).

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
  domain/              pure business logic: check-in schema/steps, Group Sync, trip stage, money
  server/              application services (auth, trips, invitations, check-ins)
  ai/                  server-only AI provider interface (no provider chosen yet)
  lib/
    env.ts             Zod-validated environment
    supabase/          browser, server and proxy clients
  proxy.ts             refreshes Supabase session cookies (Next 16 "middleware")
supabase/migrations/   SQL migrations, explicit grants + RLS on every table
supabase/tests/        authorization tests that run the real migrations in PGlite
```

## Environment

See [`.env.example`](./.env.example). Only `NEXT_PUBLIC_*` values reach the browser. Never put
the Supabase secret/service-role key or AI keys in a `NEXT_PUBLIC_` variable.
