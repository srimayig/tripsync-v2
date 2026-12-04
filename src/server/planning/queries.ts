import "server-only";
import { cache } from "react";
import { z } from "zod";
import { aiOption, type AiOption } from "@/domain/planning/ai-schemas";
import type { GroupView } from "@/domain/planning/constraints";
import { COST_CATEGORIES, EVIDENCE_LEVELS, type BudgetFit, type CostLine } from "@/domain/planning/costs";
import { parseRevision, staleReasons, type InputSnapshot } from "@/domain/planning/freshness";
import { RESOLUTION_KEYS, redactDeep } from "@/domain/planning/privacy";
import { isShareable, researchModeOf, type ResearchMode } from "@/domain/planning/research-mode";
import type { Check } from "@/domain/planning/validate";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { storedLogistics, type StoredLogistics } from "@/domain/planning/logistics";

/**
 * Read models for Trip HQ planning screens. Every query runs as the signed-in
 * user, so RLS limits results to trips they belong to. Stored JSON is parsed
 * defensively: anything unexpected is dropped rather than rendered.
 *
 * AI text is passed through the privacy boundary again on read. New output
 * was already redacted (with the private figures) before it was stored; this
 * pass (which can't see private figures) also protects output stored before
 * that, by removing amounts stated in budget terms.
 *
 * Content from Google Search / Maps grounding (including everything stored
 * before the research mode was recorded) is never returned for display or
 * reuse: its terms don't permit shared display. Those reads return null, as
 * if nothing had been generated, and getWithheldPlanning says what was
 * withheld so pages can explain it.
 */

/** Read-time privacy pass over everything except sources (provider attribution). */
function shared<T extends object>(view: T): T {
  if (!("sources" in view)) return redactDeep(view, null, RESOLUTION_KEYS);
  const { sources, ...rest } = view;
  return { ...redactDeep(rest, null, RESOLUTION_KEYS), sources } as T;
}

export type Source = { ref: number; kind: "web" | "maps"; title: string; url: string };

export type GenerationStatus = {
  kind: "recommendations" | "itinerary";
  status: "running" | "succeeded" | "failed";
  errorCode: string | null;
  createdAt: string;
};

export type OptionView = {
  id: string;
  position: number;
  verdict: "recommended" | "rejected";
  title: string;
  destination: string;
  region: string;
  content: AiOption | null;
  checks: Check[];
  perPersonCents: number | null;
  costCompleteness: "complete" | "partial";
  budgetFit: BudgetFit;
  costs: CostLine[];
};

export type RecommendationSetView = {
  id: string;
  /** Always "none" for content that's returned (grounded content is withheld). */
  researchMode: ResearchMode;
  createdAt: string;
  model: string;
  participantCount: number;
  staleReasons: string[];
  assumptions: string[];
  aiBlockers: { title: string; detail: string; resolutions: string[] }[];
  searchQueries: string[];
  /** Google Search Suggestions HTML from grounding, shown unmodified. Null for older sets. */
  searchEntryPoint: string | null;
  group: GroupView | null;
  participation: { expected: number | null; joined: number; submitted: number; everyoneIn: boolean } | null;
  options: OptionView[];
  sources: Source[];
};

const checkSchema = z.object({
  id: z.string(),
  label: z.string(),
  status: z.enum(["validated", "evidence", "planned", "unresolved", "tension", "violated"]),
  detail: z.string(),
});

const costRow = z.object({
  category: z.enum(COST_CATEGORIES),
  label: z.string(),
  allocation: z.enum(["per_person", "shared"]),
  amount_cents: z.number().int().nullable(),
  evidence: z.enum(EVIDENCE_LEVELS),
  source_refs: z.array(z.number().int()),
  note: z.string().nullable(),
  position: z.number().int(),
});

const toCostLine = (r: z.infer<typeof costRow>): CostLine => ({
  category: r.category,
  label: r.label,
  allocation: r.allocation,
  amountCents: r.amount_cents,
  evidence: r.evidence,
  sourceRefs: r.source_refs,
  note: r.note ?? undefined,
});

const sourceRow = z.object({ ref: z.number().int(), kind: z.enum(["web", "maps"]), title: z.string(), url: z.string() });

function checks(value: unknown): Check[] {
  const list = (value as { checks?: unknown })?.checks;
  return Array.isArray(list) ? list.flatMap((c) => (checkSchema.safeParse(c).success ? [c as Check] : [])) : [];
}

/**
 * True when the planning migration hasn't been applied to this database yet
 * (missing table or function). Reads then behave as "nothing generated yet"
 * so the rest of Trip HQ keeps working during a staged rollout.
 */
function schemaMissing(error: { code?: string } | null): boolean {
  return Boolean(error && ["42P01", "42883", "PGRST202", "PGRST205"].includes(error.code ?? ""));
}

const snapshotSchema = z.object({
  member_count: z.number().int(),
  submitted_count: z.number().int(),
  last_submitted_at: z.string().nullable(),
});

export const getPlanningSnapshot = cache(async (tripId: string): Promise<InputSnapshot | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_planning_snapshot", { p_trip_id: tripId });
  if (schemaMissing(error)) return null;
  if (error) throw new Error(`Failed to load planning snapshot: ${error.message}`);
  const s = snapshotSchema.parse(data);
  return {
    memberCount: s.member_count,
    submittedCount: s.submitted_count,
    lastSubmittedAt: s.last_submitted_at ? new Date(s.last_submitted_at).toISOString() : null,
  };
});

function staleness(revision: string, now: InputSnapshot | null): string[] {
  const then = parseRevision(revision);
  return then && now ? staleReasons(then, now) : [];
}

/** Latest generation of each kind, to show progress and failures. */
export const getGenerationStatus = cache(async (tripId: string) => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("ai_generation_requests")
    .select("kind, status, error_code, created_at")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: false })
    .limit(10);
  if (schemaMissing(error)) return { recommendations: null, itinerary: null };
  if (error) throw new Error(`Failed to load generation status: ${error.message}`);
  const latest = (kind: GenerationStatus["kind"]): GenerationStatus | null => {
    const row = data?.find((r) => r.kind === kind);
    return row
      ? { kind, status: row.status, errorCode: row.error_code, createdAt: row.created_at }
      : null;
  };
  return { recommendations: latest("recommendations"), itinerary: latest("itinerary") };
});

export const getLatestRecommendations = cache(async (tripId: string): Promise<RecommendationSetView | null> => {
  const supabase = await createSupabaseServerClient();
  const { data: set, error } = await supabase
    .from("recommendation_sets")
    .select("id, created_at, model, participant_count, input_revision, summary")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (schemaMissing(error)) return null;
  if (error) throw new Error(`Failed to load recommendations: ${error.message}`);
  if (!set) return null;
  if (!isShareable(researchModeOf((set.summary as { researchMode?: unknown } | null)?.researchMode))) return null;

  const [{ data: options }, { data: sources }, snapshot] = await Promise.all([
    supabase
      .from("recommendation_options")
      .select("id, position, verdict, title, destination, region, content, validation, per_person_cents, cost_completeness, budget_fit")
      .eq("set_id", set.id)
      .order("position"),
    supabase.from("plan_sources").select("ref, kind, title, url").eq("set_id", set.id).order("ref"),
    getPlanningSnapshot(tripId),
  ]);
  const optionIds = (options ?? []).map((o) => o.id);
  const { data: costs } = optionIds.length
    ? await supabase
        .from("plan_cost_items")
        .select("option_id, category, label, allocation, amount_cents, evidence, source_refs, note, position")
        .in("option_id", optionIds)
        .order("position")
    : { data: [] };

  const summary = (set.summary ?? {}) as Record<string, unknown>;
  const researchMode = researchModeOf(summary.researchMode);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return shared({
    id: set.id,
    researchMode: researchMode as ResearchMode,
    createdAt: set.created_at,
    model: set.model,
    participantCount: set.participant_count,
    staleReasons: staleness(set.input_revision, snapshot),
    assumptions: strings(summary.assumptions),
    aiBlockers: z
      .array(z.object({ title: z.string(), detail: z.string(), resolutions: z.array(z.string()) }))
      .catch([])
      .parse(summary.aiBlockers),
    searchQueries: strings(summary.searchQueries),
    searchEntryPoint: typeof summary.searchEntryPoint === "string" ? summary.searchEntryPoint : null,
    group: (summary.group as GroupView | undefined) ?? null,
    participation: (summary.participation as RecommendationSetView["participation"]) ?? null,
    options: (options ?? []).map((o) => {
      const content = aiOption.safeParse(o.content);
      return {
        id: o.id,
        position: o.position,
        verdict: o.verdict,
        title: o.title,
        destination: o.destination,
        region: o.region,
        content: content.success ? content.data : null,
        checks: checks(o.validation),
        perPersonCents: o.per_person_cents,
        costCompleteness: o.cost_completeness,
        budgetFit: o.budget_fit,
        costs: (costs ?? [])
          .filter((c) => c.option_id === o.id)
          .flatMap((c) => {
            const r = costRow.safeParse(c);
            return r.success ? [toCostLine(r.data)] : [];
          }),
      };
    }),
    sources: (sources ?? []).flatMap((s) => (sourceRow.safeParse(s).success ? [s as Source] : [])),
  });
});

export const getSelection = cache(async (tripId: string) => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("trip_selections")
    .select("option_id, selected_at, option:recommendation_options (title, destination, content)")
    .eq("trip_id", tripId)
    .maybeSingle();
  if (schemaMissing(error)) return null;
  if (error) throw new Error(`Failed to load selection: ${error.message}`);
  if (!data) return null;
  const option = (Array.isArray(data.option) ? data.option[0] : data.option) as
    | { title: string; destination: string; content: unknown }
    | undefined;
  if (!option || !isShareable(researchModeOf((option.content as { researchMode?: unknown } | null)?.researchMode))) return null;
  const parsed = aiOption.safeParse(option.content);
  if (!parsed.success) return null;
  return shared({
    optionId: data.option_id as string,
    selectedAt: data.selected_at as string,
    title: option.title,
    destination: option.destination,
    option: parsed.data,
  });
});

export type ItineraryItemView = {
  day: number;
  date: string | null;
  position: number;
  slot: "travel" | "morning" | "afternoon" | "evening" | "overnight";
  kind: "activity" | "meal" | "travel" | "stay" | "free_time";
  title: string;
  details: string;
  durationMinutes: number | null;
  optional: boolean;
  sourceRefs: number[];
};

export type ItineraryView = {
  id: string;
  /** Always "none" for content that's returned (grounded content is withheld). */
  researchMode: ResearchMode;
  optionId: string;
  version: number;
  createdAt: string;
  status: "valid" | "needs_review";
  staleReasons: string[];
  participantCount: number;
  title: string;
  overview: string;
  mealPlan: string;
  needsAddressed: { need: string; how: string; sourceRefs: number[] }[];
  verificationNeeded: string[];
  days: { day: number; date: string | null; theme: string }[];
  logistics: StoredLogistics | null;
  repaired: boolean;
  checks: Check[];
  perPersonCents: number | null;
  costCompleteness: "complete" | "partial";
  budgetFit: BudgetFit;
  items: ItineraryItemView[];
  costs: CostLine[];
  sources: Source[];
};

const overviewSchema = z.object({
  title: z.string(),
  overview: z.string(),
  mealPlan: z.string(),
  needsAddressed: z
    .array(z.object({ need: z.string(), how: z.string(), sourceRefs: z.array(z.number().int()) }))
    .catch([])
    .default([]),
  verificationNeeded: z.array(z.string()),
  days: z.array(z.object({ day: z.number().int(), date: z.string().nullable(), theme: z.string() })),
  /** Absent on itineraries made before stay and travel sections existed. */
  logistics: storedLogistics.nullable().catch(null).default(null),
  repaired: z.boolean(),
});

/** The newest itinerary for the trip, whichever option it was built for. */
export const getLatestItinerary = cache(async (tripId: string): Promise<ItineraryView | null> => {
  const supabase = await createSupabaseServerClient();
  const { data: it, error } = await supabase
    .from("itineraries")
    .select("id, option_id, version, created_at, status, input_revision, participant_count, overview, validation, per_person_cents, cost_completeness, budget_fit")
    .eq("trip_id", tripId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (schemaMissing(error)) return null;
  if (error) throw new Error(`Failed to load itinerary: ${error.message}`);
  if (!it) return null;
  const researchMode = researchModeOf((it.overview as { researchMode?: unknown } | null)?.researchMode);
  if (!isShareable(researchMode)) return null;
  const overview = overviewSchema.safeParse(it.overview);
  if (!overview.success) return null;

  const [{ data: items }, { data: costs }, { data: sources }, snapshot] = await Promise.all([
    supabase
      .from("itinerary_items")
      .select("day, date, position, slot, kind, title, details, duration_minutes, optional, source_refs")
      .eq("itinerary_id", it.id)
      .order("day")
      .order("position"),
    supabase
      .from("plan_cost_items")
      .select("category, label, allocation, amount_cents, evidence, source_refs, note, position")
      .eq("itinerary_id", it.id)
      .order("position"),
    supabase.from("plan_sources").select("ref, kind, title, url").eq("itinerary_id", it.id).order("ref"),
    getPlanningSnapshot(tripId),
  ]);

  return shared({
    id: it.id,
    researchMode: researchMode as ResearchMode,
    optionId: it.option_id,
    version: it.version,
    createdAt: it.created_at,
    status: it.status,
    staleReasons: staleness(it.input_revision, snapshot),
    participantCount: it.participant_count,
    ...overview.data,
    checks: checks(it.validation),
    perPersonCents: it.per_person_cents,
    costCompleteness: it.cost_completeness,
    budgetFit: it.budget_fit,
    items: (items ?? []).map((i) => ({
      day: i.day,
      date: i.date,
      position: i.position,
      slot: i.slot,
      kind: i.kind,
      title: i.title,
      details: i.details,
      durationMinutes: i.duration_minutes,
      optional: i.optional,
      sourceRefs: i.source_refs ?? [],
    })),
    costs: (costs ?? []).flatMap((c) => {
      const r = costRow.safeParse(c);
      return r.success ? [toCostLine(r.data)] : [];
    }),
    sources: (sources ?? []).flatMap((s) => (sourceRow.safeParse(s).success ? [s as Source] : [])),
  });
});

/** The getaway estimate's cost lines for an option, to compare with an itinerary built from it. */
export const getOptionCosts = cache(async (optionId: string): Promise<CostLine[]> => {
  const supabase = await createSupabaseServerClient();
  const { data: option } = await supabase.from("recommendation_options").select("content").eq("id", optionId).maybeSingle();
  if (!option || !isShareable(researchModeOf((option.content as { researchMode?: unknown } | null)?.researchMode))) return [];
  const { data, error } = await supabase
    .from("plan_cost_items")
    .select("category, label, allocation, amount_cents, evidence, source_refs, note, position")
    .eq("option_id", optionId)
    .order("position");
  if (schemaMissing(error)) return [];
  if (error) throw new Error(`Failed to load option costs: ${error.message}`);
  return shared({
    lines: (data ?? []).flatMap((c) => {
      const r = costRow.safeParse(c);
      return r.success ? [toCostLine(r.data)] : [];
    }),
  }).lines;
});

/**
 * Whether getaway options / an itinerary were generated but are withheld
 * because they came from Google grounding (or predate the research mode).
 * Works before and after the grounding-restrictions migration: before it,
 * the latest row is visible but not shareable; after it, the database hides
 * the row, so a successful generation with no visible shareable result
 * means it was withheld. Reads only modes and statuses, never content.
 */
export const getWithheldPlanning = cache(async (tripId: string) => {
  const supabase = await createSupabaseServerClient();
  const [{ data: set, error: e1 }, { data: it, error: e2 }, { data: runs, error: e3 }] = await Promise.all([
    supabase.from("recommendation_sets").select("mode:summary->>researchMode").eq("trip_id", tripId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("itineraries").select("mode:overview->>researchMode").eq("trip_id", tripId).order("version", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("ai_generation_requests").select("kind").eq("trip_id", tripId).eq("status", "succeeded"),
  ]);
  if (schemaMissing(e1) || schemaMissing(e2) || schemaMissing(e3)) return { recommendations: false, itinerary: false };
  if (e1 || e2 || e3) throw new Error("Failed to load planning status");
  const generated = (kind: string) => (runs ?? []).some((r) => r.kind === kind);
  const withheld = (row: { mode: unknown } | null, kind: string) =>
    row ? !isShareable(researchModeOf(row.mode)) : generated(kind);
  return { recommendations: withheld(set, "recommendations"), itinerary: withheld(it, "itinerary") };
});
