import {
  ACCESSIBILITY,
  ACTIVITIES,
  ATMOSPHERES,
  DIETARY,
  LANDSCAPES,
  PACES,
  STAY_TYPES,
  TRANSPORT_MODES,
  labelOf,
  type BudgetBand,
  type PaceId,
  type StayTypeId,
  type TransportModeId,
} from "@/domain/checkin/options";
import type { SharedAnswers } from "@/domain/checkin/schema";

/**
 * Deterministic Group Sync. Works only on anonymized inputs from the
 * database: per-traveler records with no identity and no sensitive fields,
 * unlinked tallies of needs, and a coarse budget band. It never sees
 * individual budgets or needs, so it cannot leak them.
 *
 * Findings are split into three kinds so the UI never confuses them:
 *   - "conflict": a requirement someone marked non-negotiable can't be met.
 *   - "tension":  preferences differ; someone will need to compromise.
 *   - "missing":  information isn't in yet; not a disagreement.
 */

export type GroupSyncInput = {
  trip: { destinationMode: "open" | "known"; destination: string | null; expectedGroupSize: number | null };
  memberCount: number;
  checkins: SharedAnswers[];
  needs: { dietary: Record<string, number>; accessibility: Record<string, number>; notesCount: number };
  departures: string[];
  budget: { submittedCount: number; hardCount: number; band: BudgetBand | null };
};

export type Tally = { id: string; label: string; count: number };
export type FindingKind = "conflict" | "tension" | "missing";
export type Finding = { kind: FindingKind; topic: string; title: string; detail: string };

export type DateWindow = { start: string; end: string; nights: number; available: number; outOf: number };

export type GroupSync = {
  readiness: { joined: number; expected: number | null; submitted: number; pending: number };
  shared: { atmospheres: Tally[]; activities: Tally[]; landscapes: Tally[] };
  dates: { window: DateWindow | null; undecided: number; targetNights: number | null };
  pace: Tally[];
  transport: { common: Tally[]; carsAvailable: number; strictestHours: number | null };
  stay: { common: Tally[]; ownRoomCount: number };
  needs: { dietary: Tally[]; accessibility: Tally[]; additionalNotes: number };
  places: { wishlist: string[]; avoid: string[]; departures: string[] };
  budget: GroupSyncInput["budget"];
  findings: Finding[];
};

const DAY_MS = 86_400_000;
const toDay = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
const fromDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

function fromCounts(counts: Record<string, number>, options: readonly { id: string; label: string }[]): Tally[] {
  const known = new Set(options.map((o) => o.id));
  return Object.entries(counts)
    .filter(([id, count]) => known.has(id) && Number.isInteger(count) && count > 0)
    .map(([id, count]) => ({ id, count, label: labelOf(options as never, id as never) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function tally<T extends string>(
  lists: T[][],
  options: readonly { id: string; label: string }[],
): Tally[] {
  const counts = new Map<string, number>();
  for (const list of lists) for (const id of new Set(list)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts.entries()]
    .map(([id, count]) => ({ id, count, label: labelOf(options as never, id as never) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Shared = picked by at least half the group, and by at least two people. */
function sharedOnly(tallies: Tally[], submitted: number) {
  const threshold = Math.max(2, Math.ceil(submitted / 2));
  return tallies.filter((t) => t.count >= threshold);
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/**
 * Finds the `nights`-long window that the most travelers can make. An optimal
 * window can always start on some traveler's earliest date, so only those
 * starts are checked.
 */
export function bestDateWindow(
  ranges: { start: string; end: string }[],
  nights: number,
): DateWindow | null {
  if (ranges.length === 0) return null;
  const spans = ranges.map((r) => ({ start: toDay(r.start), end: toDay(r.end) }));
  let best: { start: number; available: number } | null = null;
  for (const candidate of [...new Set(spans.map((s) => s.start))].sort((a, b) => a - b)) {
    const available = spans.filter((s) => s.start <= candidate && s.end >= candidate + nights).length;
    if (!best || available > best.available) best = { start: candidate, available };
  }
  if (!best || best.available === 0) return null;
  return {
    start: fromDay(best.start),
    end: fromDay(best.start + nights),
    nights,
    available: best.available,
    outOf: ranges.length,
  };
}

function splitPlaces(values: string[]) {
  const seen = new Map<string, string>();
  for (const value of values) {
    for (const part of value.split(/[,;\n]/)) {
      const trimmed = part.trim();
      if (trimmed && !seen.has(trimmed.toLowerCase())) seen.set(trimmed.toLowerCase(), trimmed);
    }
  }
  return [...seen.values()];
}

function intersect<T>(lists: T[][]): T[] {
  if (lists.length === 0) return [];
  return lists.reduce((acc, list) => acc.filter((x) => list.includes(x)));
}

export function reconcileGroup(input: GroupSyncInput): GroupSync {
  const { checkins, trip, memberCount, budget, needs: needsInput, departures } = input;
  const submitted = checkins.length;
  const expected = trip.expectedGroupSize;
  const findings: Finding[] = [];
  const hard = (id: SharedAnswers["nonNegotiables"][number]) =>
    checkins.filter((c) => c.nonNegotiables.includes(id)).length;

  // --- Readiness -----------------------------------------------------------
  const pending = memberCount - submitted;
  if (expected && memberCount < expected) {
    const missing = expected - memberCount;
    findings.push({
      kind: "missing",
      topic: "travelers",
      title: `${missing} more ${missing === 1 ? "traveler" : "travelers"} expected`,
      detail: "Share the invite link so everyone can check in.",
    });
  }
  if (pending > 0) {
    findings.push({
      kind: "missing",
      topic: "check-ins",
      title: `${pending} ${pending === 1 ? "check-in" : "check-ins"} still to come`,
      detail: "Group Sync updates as each traveler finishes.",
    });
  }

  // --- Interests -----------------------------------------------------------
  const atmospheres = tally(checkins.map((c) => c.atmospheres), ATMOSPHERES);
  const activities = tally(checkins.map((c) => c.activities), ACTIVITIES);
  const landscapes = tally(checkins.map((c) => c.landscapes), LANDSCAPES);

  // --- Dates ---------------------------------------------------------------
  const dated = checkins.filter((c) => c.dateFlexibility !== "unsure" && c.startDate && c.endDate);
  const undecided = submitted - dated.length;
  const targetNights = submitted > 0 ? median(checkins.map((c) => c.nights)) : null;
  const window =
    targetNights !== null
      ? bestDateWindow(
          dated.map((c) => ({ start: c.startDate, end: c.endDate })),
          targetNights,
        )
      : null;

  if (undecided > 0) {
    findings.push({
      kind: "missing",
      topic: "dates",
      title: `${undecided} ${undecided === 1 ? "traveler hasn’t" : "travelers haven’t"} shared dates`,
      detail: "Date matching will improve once everyone adds availability.",
    });
  }
  if (dated.length >= 2) {
    const excluded = dated.length - (window?.available ?? 0);
    if (excluded > 0) {
      const datesAreHard = dated.some((c) => c.nonNegotiables.includes("dates"));
      findings.push({
        kind: datesAreHard ? "conflict" : "tension",
        topic: "dates",
        title: window
          ? `No ${targetNights}-night window works for everyone yet`
          : "Nobody’s dates overlap yet",
        detail: window
          ? `The best option works for ${window.available} of ${dated.length} travelers.${
              datesAreHard ? " Some travelers marked their dates as non-negotiable." : " Someone may need to flex."
            }`
          : "Try a shorter trip or wider date ranges.",
      });
    }
  }

  // --- Pace ----------------------------------------------------------------
  const pace = tally(checkins.map((c) => (c.pace ? [c.pace] : [])), PACES);
  const paces = new Set(checkins.map((c) => c.pace).filter(Boolean) as PaceId[]);
  if (paces.has("relaxed") && paces.has("packed")) {
    findings.push({
      kind: "tension",
      topic: "pace",
      title: "Different ideas about pace",
      detail: "Some want downtime, some want a packed schedule. Plan optional add-ons.",
    });
  }

  // --- Transport -----------------------------------------------------------
  const commonModes = intersect(checkins.map((c) => c.transportModes as TransportModeId[]));
  const carsAvailable = checkins.filter((c) => c.driverRole === "car_and_driver").length;
  const hourLimits = checkins.map((c) => c.maxTravelHours).filter((h): h is 2 | 4 | 6 => !!h && h > 0);
  const strictestHours = hourLimits.length ? Math.min(...hourLimits) : null;
  if (submitted >= 2 && commonModes.length === 0) {
    findings.push({
      kind: hard("transport_modes") > 0 ? "conflict" : "tension",
      topic: "transport",
      title: "No way of getting there suits everyone",
      detail: "Travelers picked different transport options with no overlap.",
    });
  }
  if (submitted >= 1 && commonModes.length === 1 && commonModes[0] === "drive" && carsAvailable === 0) {
    findings.push({
      kind: "missing",
      topic: "transport",
      title: "Driving works for everyone, but no one has a car yet",
      detail: "A rental car or a car from someone not yet checked in could solve this.",
    });
  }

  // --- Stay ----------------------------------------------------------------
  const commonStay = intersect(checkins.map((c) => c.stayTypes as StayTypeId[]));
  const ownRoomCount = checkins.filter((c) => c.rooming === "own_room").length;
  if (submitted >= 2 && commonStay.length === 0) {
    findings.push({
      kind: hard("stay_types") > 0 ? "conflict" : "tension",
      topic: "stay",
      title: "No kind of stay suits everyone",
      detail: "Travelers picked different accommodation types with no overlap.",
    });
  }

  // --- Needs (always hard, never attributed) -------------------------------
  const dietary = fromCounts(needsInput.dietary, DIETARY);
  const accessibility = fromCounts(needsInput.accessibility, ACCESSIBILITY);
  const additionalNotes = needsInput.notesCount;

  // --- Places --------------------------------------------------------------
  const wishlist = splitPlaces(checkins.map((c) => c.wishlist));
  const avoid = splitPlaces(checkins.map((c) => c.avoid));
  const clash = wishlist.filter((w) => avoid.some((a) => a.toLowerCase() === w.toLowerCase()));
  if (clash.length > 0) {
    findings.push({
      kind: "tension",
      topic: "destination",
      title: `${clash.join(", ")} is on both the wishlist and the avoid list`,
      detail: "Someone would love it, someone would rather not go.",
    });
  }
  if (trip.destinationMode === "known") {
    const notFlexible = checkins.filter((c) => c.openToAlternatives === false).length;
    const flexible = checkins.filter((c) => c.openToAlternatives === true).length;
    if (notFlexible > 0 && flexible > 0) {
      findings.push({
        kind: "tension",
        topic: "destination",
        title: `Mixed feelings about ${trip.destination ?? "the destination"}`,
        detail: `${flexible} open to alternatives, ${notFlexible} set on it.`,
      });
    }
  }

  // --- Budget --------------------------------------------------------------
  if (budget.submittedCount > 0 && budget.submittedCount < 3) {
    findings.push({
      kind: "missing",
      topic: "budget",
      title: "Group budget range unlocks at 3 check-ins",
      detail: "Until then, it stays hidden so no one’s budget can be guessed.",
    });
  }

  const order: Record<FindingKind, number> = { conflict: 0, tension: 1, missing: 2 };
  findings.sort((a, b) => order[a.kind] - order[b.kind]);

  return {
    readiness: { joined: memberCount, expected, submitted, pending },
    shared: {
      atmospheres: sharedOnly(atmospheres, submitted),
      activities: sharedOnly(activities, submitted),
      landscapes: sharedOnly(landscapes, submitted),
    },
    dates: { window, undecided, targetNights },
    pace,
    transport: {
      common: commonModes.map((id) => ({ id, label: labelOf(TRANSPORT_MODES, id), count: submitted })),
      carsAvailable,
      strictestHours,
    },
    stay: {
      common: commonStay.map((id) => ({ id, label: labelOf(STAY_TYPES, id), count: submitted })),
      ownRoomCount,
    },
    needs: { dietary, accessibility, additionalNotes },
    places: { wishlist, avoid, departures },
    budget,
    findings,
  };
}
