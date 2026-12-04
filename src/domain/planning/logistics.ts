import { z } from "zod";
import type { AiItinerary, AiItineraryItem } from "./ai-schemas";
import { aiStayPlan, aiTransportPlan } from "./ai-schemas";
import type { GroupConstraints } from "./constraints";
import type { CostLine } from "./costs";
import type { Check } from "./validate";

/**
 * Where the group stays and how it gets around: the itinerary's logistics
 * sections. They're descriptive. The authoritative plan is still the
 * itinerary items and cost lines; alternatives are for comparison only and
 * never count toward any total.
 */

// ---------------------------------------------------------------------------
// Suggested start times, stored as a fixed prefix in an item's details
// (there is no time column). Always a suggestion, never a schedule.
// ---------------------------------------------------------------------------

const PREFIX = /^Around (\d{1,2}:\d{2} [AP]M) · /;

export function formatStartTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export function withStartTime(details: string, startTime: string | null): string {
  if (!startTime || PREFIX.test(details)) return details;
  return `Around ${formatStartTime(startTime)} · ${details}`;
}

/** Splits a stored item's details into its suggested time (if any) and the rest. */
export function splitStartTime(details: string): { time: string | null; details: string } {
  const m = details.match(PREFIX);
  return m ? { time: m[1], details: details.slice(m[0].length) } : { time: null, details };
}

// ---------------------------------------------------------------------------
// Stored shape
// ---------------------------------------------------------------------------

const bookAheadRef = z.object({ day: z.number().int(), title: z.string() });

export const storedLogistics = z.object({
  stay: aiStayPlan,
  transport: aiTransportPlan,
  preparation: z.array(z.string()),
  /** Items the plan suggests reserving ahead, by day and title. */
  bookAhead: z.array(bookAheadRef),
  /** Set once a later change touched what a section describes. */
  review: z.object({ stay: z.boolean(), transport: z.boolean() }),
});
export type StoredLogistics = z.infer<typeof storedLogistics>;

export function logisticsOf(itinerary: AiItinerary): StoredLogistics {
  return {
    stay: itinerary.stay,
    transport: itinerary.transport,
    preparation: itinerary.preparation,
    bookAhead: itinerary.days.flatMap((d) =>
      d.items.filter((i) => i.bookAhead && i.kind !== "stay" && i.kind !== "free_time").map((i) => ({ day: d.day, title: i.title })),
    ),
    review: { stay: false, transport: false },
  };
}

// ---------------------------------------------------------------------------
// Validation against the group's hard constraints
// ---------------------------------------------------------------------------

type LogisticsResult = {
  checks: Check[];
  repairable: string[];
  /** The sections with any alternative that breaks a hard limit removed. */
  cleaned: Pick<AiItinerary, "stay" | "transport">;
};

function groupLodgingCents(costs: CostLine[], participants: number): number | null {
  const lines = costs.filter((c) => c.category === "lodging");
  if (lines.length === 0 || lines.some((c) => c.amountCents === null)) return null;
  return lines.reduce((s, c) => s + (c.amountCents ?? 0) * (c.allocation === "per_person" ? participants : 1), 0);
}

export function checkLogistics(itinerary: AiItinerary, gc: GroupConstraints, costLines: CostLine[]): LogisticsResult {
  const checks: Check[] = [];
  const repairable: string[] = [];
  const { allowedModes, maxHoursHard } = gc.transport;
  const modeOk = (mode: string) => !allowedModes || (allowedModes as string[]).includes(mode);
  const hoursOk = (h: number | null) => maxHoursHard === null || h === null || h <= maxHoursHard;
  const stayOk = (type: string) => !gc.stay.allowedTypes || (gc.stay.allowedTypes as string[]).includes(type);

  const { there, back } = itinerary.transport;
  const legsOk = [there, back].every((l) => modeOk(l.mode) && hoursOk(l.durationHours));
  const recommendedStayOk = stayOk(itinerary.stay.recommended.type);
  if (!legsOk || !recommendedStayOk) {
    const msg = !legsOk
      ? "The trip there or back uses a way of travel or a travel time the group ruled out; use one that fits."
      : "The recommended place to stay is a type the group ruled out; recommend one that fits.";
    checks.push({ id: "logistics", label: "Stay and travel", status: "violated", detail: msg });
    repairable.push(msg);
  }

  const cleaned = {
    stay: { ...itinerary.stay, alternatives: itinerary.stay.alternatives.filter((a) => stayOk(a.type)) },
    transport: {
      ...itinerary.transport,
      alternatives: itinerary.transport.alternatives.filter((a) => modeOk(a.mode) && hoursOk(a.durationHours)),
    },
  };

  if (checks.length === 0) {
    const total = itinerary.stay.recommended.totalUsd;
    const lodging = groupLodgingCents(costLines, gc.participants);
    const tolerance = (c: number) => Math.max(5_000, Math.round(c * 0.2));
    if (total !== null && lodging !== null && Math.abs(total * 100 - lodging) > tolerance(lodging)) {
      checks.push({
        id: "logistics",
        label: "Stay and travel",
        status: "tension",
        detail: "The place-to-stay estimate and the budget’s lodging line don’t match. The budget uses the lodging line; check the price before booking.",
      });
    } else {
      checks.push({ id: "logistics", label: "Stay and travel", status: "planned", detail: "Stay and travel follow the group’s firm limits. Prices and availability still need checking." });
    }
  }
  return { checks, repairable, cleaned };
}

// ---------------------------------------------------------------------------
// Carrying the sections into a new version after an approved change
// ---------------------------------------------------------------------------

type PlanLike = {
  items: Pick<AiItineraryItem, "kind" | "title" | "details">[] | { kind: string; title: string; details: string }[];
  costs: Pick<CostLine, "category" | "label" | "amountCents" | "allocation">[];
};

const STAY_COSTS = new Set(["lodging"]);
const TRANSPORT_COSTS = new Set(["transport", "local_transport"]);

function signature(plan: PlanLike, kinds: Set<string>, categories: Set<string>): string {
  const items = plan.items.filter((i) => kinds.has(i.kind)).map((i) => `${i.kind}|${i.title}|${i.details}`).sort();
  const costs = plan.costs
    .filter((c) => categories.has(c.category))
    .map((c) => `${c.category}|${c.label}|${c.allocation}|${c.amountCents}`)
    .sort();
  return JSON.stringify([items, costs]);
}

/**
 * The previous version's sections, flagged for review where the change
 * touched the stay or travel items or their cost lines. A flag never clears
 * on its own: only a newly generated itinerary resets it. The bookAhead list
 * keeps only items that still exist.
 */
export function carryLogistics(previous: StoredLogistics | null, before: PlanLike, after: PlanLike & { items: { day?: number; kind: string; title: string; details: string }[] }): StoredLogistics | null {
  if (!previous) return null;
  const stayChanged = signature(before, new Set(["stay"]), STAY_COSTS) !== signature(after, new Set(["stay"]), STAY_COSTS);
  const transportChanged =
    signature(before, new Set(["travel"]), TRANSPORT_COSTS) !== signature(after, new Set(["travel"]), TRANSPORT_COSTS);
  const present = new Set(after.items.map((i) => `${i.day}|${i.title}`));
  return {
    ...previous,
    bookAhead: previous.bookAhead.filter((b) => present.has(`${b.day}|${b.title}`)),
    review: { stay: previous.review.stay || stayChanged, transport: previous.review.transport || transportChanged },
  };
}

/** Rewrites 24-hour times in model text ("16:00", "13:00 - 14:00") as "4:00 PM". Leaves "9:30 AM" alone. */
export function humanizeTimes(text: string): string {
  return text.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b(?!\s?[AaPp]\.?[Mm])/g, (_, h: string, m: string) => formatStartTime(`${h.padStart(2, "0")}:${m}`));
}
