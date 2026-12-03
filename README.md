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
| `pnpm check`     | Lint + typecheck + build           |

`GET /api/health` reports whether Supabase and AI credentials are **present** (not whether
they work).

## Structure

```
src/
  app/                 routes and server entry points (thin)
    api/health/        deployment check
    plan/              Start Planning entry (Trip Check-In lands here next)
  components/
    ui/                design-system primitives (Button, Container, Pill…)
    layout/            header, footer, logo
    landing/           landing page sections
  content/             static content (photo registry)
  domain/              pure business logic (money in integer cents, cost confidence)
  ai/                  server-only AI provider interface (no provider chosen yet)
  lib/
    env.ts             Zod-validated environment
    supabase/          browser, server and proxy clients
  proxy.ts             refreshes Supabase session cookies (Next 16 "middleware")
supabase/migrations/   SQL migrations, RLS on every table
```

## Environment

See [`.env.example`](./.env.example). Only `NEXT_PUBLIC_*` values reach the browser. Never put
the Supabase secret/service-role key or AI keys in a `NEXT_PUBLIC_` variable.
