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
- **Focus.** Deferred features (Discover, Community, My World, Memories, booking/payments,
  on-trip concierge) stay as "Coming soon". Prefer one working end-to-end flow over breadth.

## Engineering

- Next.js 16 App Router (Cache Components on — runtime reads like `cookies()` must sit
  behind `<Suspense>`; middleware is `src/proxy.ts`), React 19, strict TypeScript,
  Tailwind v4, pnpm, Supabase (Postgres + Auth + RLS), Zod. Deployed on Vercel.
- Modular monolith. Module boundaries:
  - `src/app` — routes and server entry points only; keep thin.
  - `src/components/{ui,layout,landing,...}` — presentation.
  - `src/domain` — pure business logic and types (no I/O, no framework imports).
  - `src/lib/supabase` — DB/auth clients; `src/lib/env.ts` — validated env.
  - `src/ai` — provider interface and task-specific structured operations.
  - `src/integrations` — external travel data (when added).
  - `supabase/migrations` — SQL migrations; every table gets RLS.
- Money is integer cents. Totals are computed in `src/domain`, never by AI.
- Secrets (service-role key, AI keys) are server-only: never `NEXT_PUBLIC_`, import
  `server-only` in modules that use them. Authorize on the server even with RLS.
- Design tokens live in `src/app/globals.css` (`@theme`). Use them, not raw hex. Warm ivory,
  forest/ocean greens, sparse terracotta/sun accents, Fraunces display + Inter body. Respect
  reduced motion; keep navigation minimal.
- Don't add dependencies or infrastructure without a clear need.

## Commands

`pnpm dev` · `pnpm build` · `pnpm lint` · `pnpm typecheck`
