import { z } from "zod";
import { DIETARY, ACCESSIBILITY, STAY_TYPES, TRANSPORT_MODES, ids } from "@/domain/checkin/options";
import { AI_EVIDENCE_LEVELS, COST_CATEGORIES } from "./costs";

/**
 * Contracts for AI output. Every response is parsed with these schemas
 * before anything else looks at it, and is then validated again by
 * deterministic code (`validate.ts`). The model:
 *   - gives whole-dollar estimates (converted to cents by code);
 *   - may only claim "unknown", "estimated" or "source_supported" evidence;
 *   - cites sources only by number from the research list it was given,
 *     never by URL, so it cannot invent a link.
 * Bounds keep a malformed or runaway response from becoming a huge payload.
 */

const shortText = (max: number) => z.string().trim().min(1).max(max);
const refs = z.array(z.number().int().min(1).max(60)).max(6);
const isoDateOrNull = z.union([z.iso.date(), z.null()]);

export const aiCostLine = z.object({
  category: z.enum(COST_CATEGORIES),
  label: shortText(80),
  allocation: z.enum(["per_person", "shared"]),
  amountUsd: z.number().int().min(0).max(20_000).nullable(),
  evidence: z.enum(AI_EVIDENCE_LEVELS),
  sourceRefs: refs,
  note: z.string().trim().max(160),
});
export type AiCostLine = z.infer<typeof aiCostLine>;

/** How a plan handles each dietary/accessibility need: a plan, not a verification. */
const needsAddressed = z
  .array(
    z.object({
      need: z.enum([...ids(DIETARY), ...ids(ACCESSIBILITY)] as [string, ...string[]]),
      how: shortText(200),
      sourceRefs: refs,
    }),
  )
  .max(12);

export const aiOption = z.object({
  title: shortText(60),
  destination: shortText(80),
  region: shortText(80),
  summary: shortText(320),
  whyItFits: z.array(shortText(200)).min(1).max(4),
  experiences: z
    .array(z.object({ name: shortText(80), detail: shortText(200), sourceRefs: refs }))
    .min(1)
    .max(6),
  transport: z.object({
    mode: z.enum(ids(TRANSPORT_MODES)),
    detail: shortText(240),
    oneWayHoursMin: z.number().min(0).max(24),
    oneWayHoursMax: z.number().min(0).max(24),
    sourceRefs: refs,
  }),
  stay: z.object({ type: z.enum(ids(STAY_TYPES)), detail: shortText(240), sourceRefs: refs }),
  nights: z.number().int().min(1).max(14),
  dates: z.object({ start: isoDateOrNull, end: isoDateOrNull, assumption: z.string().trim().max(200) }),
  costs: z.array(aiCostLine).min(1).max(16),
  needsAddressed: needsAddressed,
  tradeoffs: z.array(shortText(200)).max(4),
  unresolved: z.array(shortText(200)).max(5),
  notIdealIf: z.array(shortText(200)).min(1).max(3),
  sourceRefs: refs,
});
export type AiOption = z.infer<typeof aiOption>;

export const aiRecommendations = z.object({
  options: z.array(aiOption).max(3),
  blockers: z
    .array(z.object({ title: shortText(120), detail: shortText(300), resolutions: z.array(shortText(200)).min(1).max(3) }))
    .max(4),
  assumptions: z.array(shortText(200)).max(6),
});
export type AiRecommendations = z.infer<typeof aiRecommendations>;

export const ITINERARY_SLOTS = ["travel", "morning", "afternoon", "evening", "overnight"] as const;
export const ITINERARY_KINDS = ["activity", "meal", "travel", "stay", "free_time"] as const;

/** A suggested local start time, "HH:MM" (24-hour). A suggestion, never a schedule. */
export const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Itinerary item details: the database allows 400 characters, including a short time prefix. */
export const ITEM_DETAILS_MAX = 380;
export const ITEMS_PER_DAY_MAX = 14;

export const aiItineraryItem = z.object({
  slot: z.enum(ITINERARY_SLOTS),
  kind: z.enum(ITINERARY_KINDS),
  title: shortText(90),
  details: z.string().trim().max(ITEM_DETAILS_MAX),
  startTime: z.string().regex(START_TIME).nullable(),
  durationMinutes: z.number().int().min(0).max(720).nullable(),
  optional: z.boolean(),
  /** Usually needs a reservation or ticket ahead of time (a suggestion to check, not a fact). */
  bookAhead: z.boolean(),
  sourceRefs: refs,
});
export type AiItineraryItem = z.infer<typeof aiItineraryItem>;

const usdOrNull = z.number().int().min(0).max(20_000).nullable();

/** One way to stay: the recommended one, or an alternative for comparison. */
export const aiStayChoice = z.object({
  name: shortText(90),
  type: z.enum(ids(STAY_TYPES)),
  area: shortText(120),
  sleeping: shortText(200),
  amenities: z.array(shortText(60)).max(5),
  convenience: shortText(200),
  /** Typical nightly price for the whole group, an estimate. */
  nightlyUsd: usdOrNull,
  /** Typical total for the whole group for all nights, an estimate. */
  totalUsd: usdOrNull,
  tradeoff: z.string().trim().max(200),
});
export type AiStayChoice = z.infer<typeof aiStayChoice>;

const aiTransportLeg = z.object({
  mode: z.enum(ids(TRANSPORT_MODES)),
  route: shortText(200),
  departureWindow: shortText(120),
  durationHours: z.number().min(0).max(24).nullable(),
});

export const aiTransportChoice = z.object({
  mode: z.enum(ids(TRANSPORT_MODES)),
  summary: shortText(200),
  durationHours: z.number().min(0).max(24).nullable(),
  /** Typical round-trip cost per person, an estimate. */
  costPerPersonUsd: usdOrNull,
  tradeoff: shortText(200),
});
export type AiTransportChoice = z.infer<typeof aiTransportChoice>;

export const aiStayPlan = z.object({
  recommended: aiStayChoice,
  why: shortText(240),
  checkIn: shortText(160),
  checkOut: shortText(160),
  alternatives: z.array(aiStayChoice).max(2),
});
export type AiStayPlan = z.infer<typeof aiStayPlan>;

export const aiTransportPlan = z.object({
  there: aiTransportLeg,
  back: aiTransportLeg,
  local: z.array(shortText(200)).max(4),
  parking: z.string().trim().max(240),
  alternatives: z.array(aiTransportChoice).max(2),
});
export type AiTransportPlan = z.infer<typeof aiTransportPlan>;

export const aiItinerary = z.object({
  title: shortText(80),
  overview: shortText(400),
  days: z
    .array(
      z.object({
        day: z.number().int().min(1).max(15),
        date: isoDateOrNull,
        theme: shortText(80),
        items: z.array(aiItineraryItem).min(1).max(ITEMS_PER_DAY_MAX),
      }),
    )
    .min(1)
    .max(15),
  stay: aiStayPlan,
  transport: aiTransportPlan,
  costs: z.array(aiCostLine).min(1).max(24),
  mealPlan: z.string().trim().max(400),
  needsAddressed: needsAddressed,
  preparation: z.array(shortText(160)).max(8),
  verificationNeeded: z.array(shortText(200)).max(8),
});
export type AiItinerary = z.infer<typeof aiItinerary>;

// ---------------------------------------------------------------------------
// Alternatives to a proposed itinerary change
// ---------------------------------------------------------------------------

export const ALTERNATIVE_ACTIONS = ["replace_item", "add_item", "remove_item", "set_cost", "remove_cost"] as const;

/**
 * One operation, flat (every field present, null when unused) so the
 * provider schema stays simple. Code converts it to a validated change
 * operation (src/domain/proposals) and drops anything that doesn't fit.
 */
export const aiOperation = z.object({
  action: z.enum(ALTERNATIVE_ACTIONS),
  day: z.number().int().min(1).max(15).nullable(),
  position: z.number().int().min(1).max(20).nullable(),
  slot: z.enum(ITINERARY_SLOTS).nullable(),
  kind: z.enum(ITINERARY_KINDS).nullable(),
  title: z.string().trim().max(90).nullable(),
  details: z.string().trim().max(240).nullable(),
  durationMinutes: z.number().int().min(0).max(720).nullable(),
  stayType: z.enum(ids(STAY_TYPES)).nullable(),
  transportMode: z.enum(ids(TRANSPORT_MODES)).nullable(),
  oneWayHours: z.number().min(0).max(24).nullable(),
  costCategory: z.enum(COST_CATEGORIES).nullable(),
  costLabel: z.string().trim().max(80).nullable(),
  replacesCostLabel: z.string().trim().max(80).nullable(),
  allocation: z.enum(["per_person", "shared"]).nullable(),
  amountUsd: z.number().int().min(0).max(20_000).nullable(),
});
export type AiOperation = z.infer<typeof aiOperation>;

export const aiAlternatives = z.object({
  alternatives: z
    .array(
      z.object({
        title: shortText(80),
        summary: shortText(300),
        tradeoffs: z.array(shortText(160)).max(3),
        toConfirm: z.array(shortText(160)).max(3),
        operations: z.array(aiOperation).min(1).max(6),
      }),
    )
    .max(2),
  noneFoundReason: z.string().trim().max(300),
});
export type AiAlternatives = z.infer<typeof aiAlternatives>;
