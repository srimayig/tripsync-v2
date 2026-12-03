import { bestDateWindow, type DateWindow } from "@/domain/group-sync/reconcile";
import { daysBetween, isCalendarDate } from "@/domain/calendar";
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
  type AccessibilityId,
  type DietaryId,
  type PaceId,
  type StayTypeId,
  type TransportModeId,
} from "@/domain/checkin/options";
import type { SubmittedAnswers } from "@/domain/checkin/schema";
import type { BudgetLimits } from "./costs";

/**
 * The deterministic group constraint model.
 *
 * Input is every planning participant's full check-in, including private
 * fields. It is built only on the server and never sent to other travelers.
 * Two views come out of it:
 *   - `toAiBrief`:   the minimum the AI needs, with no identities or notes.
 *   - `toGroupView`: what any member may see, with no individual budgets.
 *
 * "Hard" means someone marked it non-negotiable (or it is always protected,
 * like dietary and accessibility needs). Hard constraints are never relaxed
 * here; when they can't all be met, `blockers` explain why and how to fix it.
 */

export type PlanningParticipant = {
  answers: SubmittedAnswers;
  budget: { maxPerPersonCents: number; isHard: boolean } | null;
};

export type PlanningTrip = { destinationMode: "open" | "known"; destination: string | null };

export type Count = { id: string; label: string; count: number };

export type Blocker = {
  id: "dates" | "transport" | "stay" | "drivers" | "destination";
  title: string;
  detail: string;
  resolutions: string[];
};

export type Tension = { id: string; title: string; detail: string };

export type GroupConstraints = {
  participants: number;
  destination: {
    mode: "open" | "known";
    fixed: string | null;
    /** For a known destination: may options propose somewhere else? */
    alternativesAllowed: boolean;
    landscapes: Count[];
    wishlist: string[];
    /** Places someone would rather avoid. Treated as exclusions. */
    excluded: string[];
  };
  dates: {
    /** Best window for travelers who gave dates, or null. */
    window: DateWindow | null;
    targetNights: number;
    nightsRange: { min: number; max: number };
    datedCount: number;
    undecidedCount: number;
    /** Travelers who marked their dates non-negotiable. */
    hardCount: number;
    /** A window that works for every traveler with non-negotiable dates. */
    hardWindow: { start: string; end: string } | null;
  };
  budget: BudgetLimits & { hardCount: number; softCount: number; missingCount: number };
  transport: {
    /** Modes every traveler with a hard transport constraint accepts. Null if nobody is strict. */
    allowedModes: TransportModeId[] | null;
    /** Modes everyone picked. */
    preferredModes: TransportModeId[];
    carsAvailable: number;
    driversWithoutCar: number;
    /** Strictest non-negotiable one-way travel time, in hours. */
    maxHoursHard: number | null;
    /** Strictest travel time anyone gave. */
    maxHoursPreferred: number | null;
  };
  interests: { atmospheres: Count[]; activities: Count[]; pace: Count[]; paceConsensus: PaceId | null };
  stay: {
    allowedTypes: StayTypeId[] | null;
    preferredTypes: StayTypeId[];
    /** Travelers who need their own room (hard). */
    ownRoomRequired: number;
  };
  needs: { dietary: DietaryId[]; accessibility: AccessibilityId[]; privateNoteCount: number };
  tradeoffs: { cost_vs_comfort: number; near_vs_far: number; do_vs_rest: number };
  departures: string[];
  blockers: Blocker[];
  tensions: Tension[];
};

function count(lists: string[][], options: readonly { id: string; label: string }[]): Count[] {
  const map = new Map<string, number>();
  for (const list of lists) for (const id of new Set(list)) map.set(id, (map.get(id) ?? 0) + 1);
  return [...map.entries()]
    .map(([id, n]) => ({ id, count: n, label: labelOf(options as never, id as never) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function intersect<T>(lists: T[][]): T[] {
  if (lists.length === 0) return [];
  return lists.reduce((acc, list) => acc.filter((x) => list.includes(x)));
}

function splitPlaces(values: string[]): string[] {
  const seen = new Map<string, string>();
  for (const v of values)
    for (const part of v.split(/[,;\n]/)) {
      const t = part.trim();
      if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t.slice(0, 80));
    }
  return [...seen.values()];
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
}

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
const isHard = (p: PlanningParticipant, id: SubmittedAnswers["nonNegotiables"][number]) =>
  p.answers.nonNegotiables.includes(id);

export function buildGroupConstraints(trip: PlanningTrip, participants: PlanningParticipant[]): GroupConstraints {
  if (participants.length === 0) throw new RangeError("At least one participant is required.");
  const answers = participants.map((p) => p.answers);
  const blockers: Blocker[] = [];
  const tensions: Tension[] = [];

  // --- Destination -----------------------------------------------------------
  const excluded = splitPlaces(answers.map((a) => a.avoid));
  const wishlist = splitPlaces(answers.map((a) => a.wishlist)).filter(
    (w) => !excluded.some((e) => e.toLowerCase() === w.toLowerCase()),
  );
  const setOnDestination = answers.filter((a) => a.openToAlternatives === false).length;
  const alternativesAllowed = trip.destinationMode === "open" || setOnDestination === 0;
  if (trip.destinationMode === "known" && trip.destination) {
    const fixed = trip.destination.toLowerCase();
    if (excluded.some((e) => fixed.includes(e.toLowerCase()) || e.toLowerCase().includes(fixed))) {
      tensions.push({
        id: "destination",
        title: `${trip.destination} is on someone’s avoid list`,
        detail: "The trip’s destination is one a traveler would rather skip.",
      });
    }
  }

  // --- Dates -----------------------------------------------------------------
  const nights = answers.map((a) => a.nights);
  const targetNights = median(nights);
  const dated = participants.filter(
    (p) =>
      p.answers.dateFlexibility !== "unsure" &&
      isCalendarDate(p.answers.startDate) &&
      isCalendarDate(p.answers.endDate),
  );
  const window = bestDateWindow(
    dated.map((p) => ({ start: p.answers.startDate, end: p.answers.endDate })),
    targetNights,
  );
  const hardDated = dated.filter((p) => isHard(p, "dates"));
  let hardWindow: { start: string; end: string } | null = null;
  if (hardDated.length > 0) {
    const start = hardDated.map((p) => p.answers.startDate).sort().at(-1)!;
    const end = hardDated.map((p) => p.answers.endDate).sort()[0];
    if (daysBetween(start, end) >= 1) hardWindow = { start, end };
    const fitsNights = hardWindow ? daysBetween(hardWindow.start, hardWindow.end) : 0;
    if (!hardWindow) {
      blockers.push({
        id: "dates",
        title: "Non-negotiable dates don’t overlap",
        detail: "Travelers who marked their dates as non-negotiable have no days in common.",
        resolutions: [
          "Ask travelers to widen their date ranges or unmark dates as non-negotiable.",
          "Plan for the travelers whose dates overlap and invite others to a separate trip.",
        ],
      });
    } else if (fitsNights < Math.min(...nights)) {
      blockers.push({
        id: "dates",
        title: "The shared dates are shorter than anyone’s trip",
        detail: `Non-negotiable dates overlap for only ${fitsNights} ${fitsNights === 1 ? "night" : "nights"}.`,
        resolutions: [
          `Plan a ${fitsNights}-night trip.`,
          "Ask travelers to widen their date ranges.",
        ],
      });
    }
  }
  if (dated.length >= 2 && window && window.available < dated.length && hardDated.length === 0) {
    tensions.push({
      id: "dates",
      title: `No ${targetNights}-night window fits everyone`,
      detail: `The best window works for ${window.available} of ${dated.length} travelers with dates.`,
    });
  }

  // --- Budget ----------------------------------------------------------------
  const hardBudgets = participants.filter((p) => p.budget?.isHard).map((p) => p.budget!.maxPerPersonCents);
  const softBudgets = participants.filter((p) => p.budget && !p.budget.isHard).map((p) => p.budget!.maxPerPersonCents);
  const budget = {
    hardCeilingCents: hardBudgets.length ? Math.min(...hardBudgets) : null,
    softTargetCents: softBudgets.length ? Math.min(...softBudgets) : null,
    hardCount: hardBudgets.length,
    softCount: softBudgets.length,
    missingCount: participants.filter((p) => !p.budget).length,
  };
  // A soft target above the hard ceiling is meaningless: the ceiling wins.
  if (budget.hardCeilingCents !== null && budget.softTargetCents !== null) {
    budget.softTargetCents = Math.min(budget.softTargetCents, budget.hardCeilingCents);
  }

  // --- Transport -------------------------------------------------------------
  const strictTransport = participants.filter((p) => isHard(p, "transport_modes"));
  const allowedModes = strictTransport.length
    ? intersect(strictTransport.map((p) => p.answers.transportModes as TransportModeId[]))
    : null;
  const preferredModes = intersect(answers.map((a) => a.transportModes as TransportModeId[]));
  const carsAvailable = answers.filter((a) => a.driverRole === "car_and_driver").length;
  const driversWithoutCar = answers.filter((a) => a.driverRole === "driver_no_car").length;
  const limits = answers.map((a) => a.maxTravelHours).filter((h): h is 2 | 4 | 6 => !!h && h > 0);
  const hardLimits = participants
    .filter((p) => isHard(p, "travel_time"))
    .map((p) => p.answers.maxTravelHours)
    .filter((h): h is 2 | 4 | 6 => !!h && h > 0);

  if (allowedModes && allowedModes.length === 0) {
    blockers.push({
      id: "transport",
      title: "No shared way of getting there within the hard transport limits",
      detail: "Travelers who made how they travel non-negotiable picked options with no overlap.",
      resolutions: [
        "Ask travelers to accept another way of getting there.",
        "Let travelers arrive separately by their own preferred mode.",
      ],
    });
  }
  const onlyDriving = (allowedModes ?? preferredModes).length === 1 && (allowedModes ?? preferredModes)[0] === "drive";
  const anyDriver = answers.some((a) => a.driverRole === "car_and_driver" || a.driverRole === "driver_no_car");
  const allAnsweredDriving = answers.every((a) => a.transportModes.includes("drive"));
  if (onlyDriving && allAnsweredDriving && !anyDriver) {
    blockers.push({
      id: "drivers",
      title: "Only driving fits, but no one who checked in can drive",
      detail: "Driving is the only way of getting there everyone picked, and every traveler who checked in is a passenger.",
      resolutions: ["Allow train, bus or flights.", "Wait for a traveler who can drive to check in."],
    });
  } else if (onlyDriving && carsAvailable === 0 && driversWithoutCar > 0) {
    tensions.push({
      id: "transport",
      title: "A rental car is likely needed",
      detail: "Someone can drive, but no one has a car. Rental costs are included in options.",
    });
  }

  // --- Stay ------------------------------------------------------------------
  const strictStay = participants.filter((p) => isHard(p, "stay_types"));
  const allowedTypes = strictStay.length
    ? intersect(strictStay.map((p) => p.answers.stayTypes as StayTypeId[]))
    : null;
  const preferredTypes = intersect(answers.map((a) => a.stayTypes as StayTypeId[]));
  if (allowedTypes && allowedTypes.length === 0) {
    blockers.push({
      id: "stay",
      title: "No shared kind of stay within the hard limits",
      detail: "Travelers who made where they stay non-negotiable picked options with no overlap.",
      resolutions: ["Ask travelers to accept another kind of stay.", "Split lodging across two places nearby."],
    });
  }
  const ownRoomRequired = participants.filter(
    (p) => p.answers.rooming === "own_room" && isHard(p, "own_room"),
  ).length;

  // --- Interests -------------------------------------------------------------
  const pace = count(answers.map((a) => (a.pace ? [a.pace] : [])), PACES);
  const paceIds = new Set(answers.map((a) => a.pace).filter(Boolean));
  if (paceIds.has("relaxed") && paceIds.has("packed")) {
    tensions.push({
      id: "pace",
      title: "Different ideas about pace",
      detail: "Plans should include optional add-ons and real downtime.",
    });
  }

  return {
    participants: participants.length,
    destination: {
      mode: trip.destinationMode,
      fixed: trip.destination,
      alternativesAllowed,
      landscapes: count(answers.map((a) => a.landscapes), LANDSCAPES),
      wishlist,
      excluded,
    },
    dates: {
      window,
      targetNights,
      nightsRange: { min: Math.min(...nights), max: Math.max(...nights) },
      datedCount: dated.length,
      undecidedCount: participants.length - dated.length,
      hardCount: hardDated.length,
      hardWindow,
    },
    budget,
    transport: {
      allowedModes,
      preferredModes,
      carsAvailable,
      driversWithoutCar,
      maxHoursHard: hardLimits.length ? Math.min(...hardLimits) : null,
      maxHoursPreferred: limits.length ? Math.min(...limits) : null,
    },
    interests: {
      atmospheres: count(answers.map((a) => a.atmospheres), ATMOSPHERES),
      activities: count(answers.map((a) => a.activities), ACTIVITIES),
      pace,
      paceConsensus: paceIds.size === 1 ? ([...paceIds][0] as PaceId) : null,
    },
    stay: { allowedTypes, preferredTypes, ownRoomRequired },
    needs: {
      dietary: [...new Set(answers.flatMap((a) => a.dietary))] as DietaryId[],
      accessibility: [...new Set(answers.flatMap((a) => a.accessibility))] as AccessibilityId[],
      privateNoteCount: answers.filter((a) => a.dietaryNotes || a.accessibilityNotes).length,
    },
    tradeoffs: {
      cost_vs_comfort: mean(answers.map((a) => a.tradeoffs.cost_vs_comfort)),
      near_vs_far: mean(answers.map((a) => a.tradeoffs.near_vs_far)),
      do_vs_rest: mean(answers.map((a) => a.tradeoffs.do_vs_rest)),
    },
    departures: splitPlaces(answers.map((a) => a.departureCity)),
    blockers,
    tensions,
  };
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

const dollars = (cents: number | null) => (cents === null ? null : Math.floor(cents / 100));
const lean = (v: number, left: string, right: string) => (v <= -0.34 ? left : v >= 0.34 ? right : "balanced");
const labels = (ids: readonly string[], options: readonly { id: string; label: string }[]) =>
  ids.map((id) => labelOf(options as never, id as never));

/**
 * The minimum the AI needs to plan. No names, ids, emails, free-text notes or
 * per-traveler records. Split into what MUST hold (hard requirements, from
 * travelers' non-negotiables and needs) and what the group merely PREFERS,
 * so a preference (e.g. "everyone's OK with flying") is never treated as a
 * requirement. Budgets are only the binding limits, needed to plan within
 * them; the AI is told never to repeat them, and code redacts them anyway
 * (privacy.ts).
 */
export function toAiBrief(gc: GroupConstraints) {
  const fixed = gc.destination.mode === "known" ? gc.destination.fixed : null;
  return {
    travelers: gc.participants,
    hardRequirements: {
      destination: fixed ? { fixed, alternativesAllowed: gc.destination.alternativesAllowed } : "open",
      mustAvoidPlaces: gc.destination.excluded.slice(0, 10),
      mustFitWithinDates: gc.dates.hardWindow,
      maxBudgetPerPersonUsd: dollars(gc.budget.hardCeilingCents),
      allowedTransportModes: gc.transport.allowedModes ?? "any",
      maxOneWayHours: gc.transport.maxHoursHard,
      allowedStayTypes: gc.stay.allowedTypes ?? "any",
      travelersNeedingOwnRoom: gc.stay.ownRoomRequired,
      mustAccommodate: {
        dietary: labels(gc.needs.dietary, DIETARY),
        accessibility: labels(gc.needs.accessibility, ACCESSIBILITY),
      },
    },
    preferences: {
      destination: fixed
        ? null
        : {
            landscapes: gc.destination.landscapes.slice(0, 5).map((c) => `${c.label} (${c.count})`),
            wishlist: gc.destination.wishlist.slice(0, 8),
          },
      nights: gc.dates.targetNights,
      acceptableNights: gc.dates.nightsRange,
      bestDateWindow: gc.dates.window
        ? { start: gc.dates.window.start, end: gc.dates.window.end, worksFor: `${gc.dates.window.available} of ${gc.dates.window.outOf}` }
        : null,
      targetBudgetPerPersonUsd: dollars(gc.budget.softTargetCents),
      transportModesEveryoneAccepts: gc.transport.preferredModes,
      preferredMaxOneWayHours: gc.transport.maxHoursPreferred,
      stayTypesEveryoneAccepts: gc.stay.preferredTypes,
      vibes: gc.interests.atmospheres.slice(0, 6).map((c) => `${c.label} (${c.count})`),
      activities: gc.interests.activities.slice(0, 10).map((c) => `${c.label} (${c.count})`),
      pace: gc.interests.pace.map((c) => `${c.label} (${c.count})`),
      spending: lean(gc.tradeoffs.cost_vs_comfort, "spend less", "stay nicer"),
      distance: lean(gc.tradeoffs.near_vs_far, "closer to home", "better destination"),
      energy: lean(gc.tradeoffs.do_vs_rest, "do more", "rest more"),
    },
    context: {
      departingFrom: gc.departures.slice(0, 8),
      carsAvailable: gc.transport.carsAvailable,
      driversWithoutCar: gc.transport.driversWithoutCar,
      travelersWithoutDates: gc.dates.undecidedCount,
      knownTensions: gc.tensions.map((t) => t.title),
    },
  };
}

export type AiBrief = ReturnType<typeof toAiBrief>;

/**
 * What any trip member may see. Needs are listed without counts (who has them
 * is never shown); budgets are described only as whether limits exist.
 */
export function toGroupView(gc: GroupConstraints) {
  return {
    participants: gc.participants,
    nights: gc.dates.targetNights,
    window: gc.dates.window,
    transport: (gc.transport.allowedModes ?? gc.transport.preferredModes).map((m) => labelOf(TRANSPORT_MODES, m)),
    maxHours: gc.transport.maxHoursHard ?? gc.transport.maxHoursPreferred,
    stay: (gc.stay.allowedTypes ?? gc.stay.preferredTypes).map((s) => labelOf(STAY_TYPES, s)),
    needs: [...labels(gc.needs.dietary, DIETARY), ...labels(gc.needs.accessibility, ACCESSIBILITY)],
    hasHardBudgets: gc.budget.hardCount > 0,
    blockers: gc.blockers,
    tensions: gc.tensions,
  };
}

export type GroupView = ReturnType<typeof toGroupView>;
