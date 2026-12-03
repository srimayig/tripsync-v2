import { daysBetween, isCalendarDate } from "@/domain/calendar";
import { ACCESSIBILITY, DIETARY, STAY_TYPES, TRANSPORT_MODES, labelOf } from "@/domain/checkin/options";
import type { AiCostLine, AiItinerary, AiOption } from "./ai-schemas";
import type { GroupConstraints } from "./constraints";
import { budgetFit, dollarsToCents, summarizeCosts, type BudgetFit, type CostLine, type CostSummary } from "./costs";

/**
 * Independent validation of AI proposals. The model's own claims are never
 * taken as proof: a constraint is only "validated" when code checked it,
 * "evidence" when a real retrieved source backs it, "unresolved" when it
 * can't be confirmed either way, and "violated" when it breaks a hard
 * constraint. Any violation rejects the proposal.
 */

export type CheckStatus = "validated" | "evidence" | "unresolved" | "tension" | "violated";
export type Check = { id: string; label: string; status: CheckStatus; detail: string };

export type SourceIntegrity = {
  /** Number of real sources retrieved for this generation (refs are 1..n). */
  sourceCount: number;
  /** References to sources that don't exist, which were removed. */
  invalidRefs: number;
};

/** Keeps only references to sources that were actually retrieved. */
export function cleanRefs(refs: number[], sourceCount: number, tally: SourceIntegrity): number[] {
  const valid = [...new Set(refs.filter((r) => Number.isInteger(r) && r >= 1 && r <= sourceCount))];
  tally.invalidRefs += refs.length - refs.filter((r) => Number.isInteger(r) && r >= 1 && r <= sourceCount).length;
  return valid;
}

/** Converts AI cost lines to domain lines with cleaned refs and honest evidence. */
export function toCostLines(lines: AiCostLine[], integrity: SourceIntegrity): CostLine[] {
  return lines.map((l) => {
    const sourceRefs = cleanRefs(l.sourceRefs, integrity.sourceCount, integrity);
    const amountCents = dollarsToCents(l.amountUsd);
    // "source_supported" without a real source is just an estimate; no amount is unknown.
    const evidence =
      amountCents === null
        ? "unknown"
        : l.evidence === "source_supported" && sourceRefs.length === 0
          ? "estimated"
          : l.evidence === "unknown"
            ? "unknown"
            : l.evidence;
    return {
      category: l.category,
      label: l.label,
      allocation: l.allocation,
      amountCents: evidence === "unknown" ? null : amountCents,
      evidence,
      sourceRefs,
      note: l.note || undefined,
    };
  });
}

const matches = (a: string, b: string) => {
  const x = a.toLowerCase().trim();
  const y = b.toLowerCase().trim();
  return x.length > 0 && y.length > 0 && (x.includes(y) || y.includes(x));
};

function budgetCheck(fit: BudgetFit, summary: CostSummary): Check {
  const detail =
    fit === "unknown"
      ? `Not every cost is known (${[...summary.missingCategories, ...summary.unknownLines.map((l) => l.label)]
          .slice(0, 3)
          .join(", ")}), so affordability can’t be confirmed.`
      : fit === "over_hard"
        ? "Estimated cost is over at least one traveler’s hard limit."
        : fit === "fits"
          ? "Estimated cost is within every traveler’s budget (checked privately)."
          : "Estimated cost is within every hard limit but above someone’s preferred budget.";
  return {
    id: "budget",
    label: "Budget",
    status: fit === "over_hard" ? "violated" : fit === "unknown" ? "unresolved" : fit === "fits" ? "validated" : "tension",
    detail,
  };
}

function needsChecks(
  needsAddressed: { need: string; how: string; sourceRefs: number[] }[],
  gc: GroupConstraints,
  integrity: SourceIntegrity,
): Check[] {
  const required = [
    ...gc.needs.dietary.map((id) => ({ id, label: labelOf(DIETARY, id) })),
    ...gc.needs.accessibility.map((id) => ({ id, label: labelOf(ACCESSIBILITY, id) })),
  ];
  return required.map(({ id, label }) => {
    const claim = needsAddressed.find((n) => n.need === id);
    if (!claim) {
      return { id: `need:${id}`, label, status: "unresolved", detail: "Not addressed yet. Confirm before booking." };
    }
    const sources = cleanRefs(claim.sourceRefs, integrity.sourceCount, integrity);
    return {
      id: `need:${id}`,
      label,
      status: sources.length > 0 ? "evidence" : "unresolved",
      detail: sources.length > 0 ? `${claim.how} (see sources; confirm before booking)` : `${claim.how} (not verified)`,
    };
  });
}

export type OptionValidation = {
  verdict: "recommended" | "rejected";
  checks: Check[];
  costLines: CostLine[];
  cost: CostSummary;
  budgetFit: BudgetFit;
  integrity: SourceIntegrity;
};

export function validateOption(option: AiOption, gc: GroupConstraints, sourceCount: number): OptionValidation {
  const integrity: SourceIntegrity = { sourceCount, invalidRefs: 0 };
  const checks: Check[] = [];

  // Destination: fixed destination and exclusions.
  if (gc.destination.mode === "known" && gc.destination.fixed && !gc.destination.alternativesAllowed) {
    const ok = matches(option.destination, gc.destination.fixed) || matches(option.region, gc.destination.fixed);
    checks.push({
      id: "destination",
      label: "Destination",
      status: ok ? "validated" : "violated",
      detail: ok ? `In ${gc.destination.fixed}, as the trip requires.` : `Not in ${gc.destination.fixed}, which the group is set on.`,
    });
  }
  const excluded = gc.destination.excluded.find((e) => matches(option.destination, e));
  if (excluded) {
    checks.push({ id: "exclusions", label: "Places to avoid", status: "violated", detail: `${excluded} is on the avoid list.` });
  } else if (gc.destination.excluded.length > 0) {
    checks.push({ id: "exclusions", label: "Places to avoid", status: "validated", detail: "Avoids every place on the avoid list." });
  }

  // Transport mode.
  const mode = option.transport.mode;
  const modeLabel = labelOf(TRANSPORT_MODES, mode);
  if (gc.transport.allowedModes && !gc.transport.allowedModes.includes(mode)) {
    checks.push({ id: "transport", label: "Getting there", status: "violated", detail: `${modeLabel} isn’t acceptable to everyone.` });
  } else if (gc.transport.preferredModes.length > 0 && !gc.transport.preferredModes.includes(mode)) {
    checks.push({ id: "transport", label: "Getting there", status: "tension", detail: `${modeLabel} isn’t everyone’s first choice.` });
  } else {
    checks.push({ id: "transport", label: "Getting there", status: "validated", detail: `${modeLabel} works for everyone.` });
  }

  // Travel time: an estimate, so at best evidence-backed, never "validated".
  const lo = Math.min(option.transport.oneWayHoursMin, option.transport.oneWayHoursMax);
  const hi = Math.max(option.transport.oneWayHoursMin, option.transport.oneWayHoursMax);
  const hasTravelSource = cleanRefs(option.transport.sourceRefs, sourceCount, integrity).length > 0;
  const hard = gc.transport.maxHoursHard;
  const preferred = gc.transport.maxHoursPreferred;
  const range = `about ${formatHours(lo)}${hi > lo ? `–${formatHours(hi)}` : ""} each way (estimate)`;
  if (hard !== null && lo > hard) {
    checks.push({ id: "travel_time", label: "Travel time", status: "violated", detail: `${range}; over the ${hard}-hour limit.` });
  } else if (hard !== null && hi > hard) {
    checks.push({ id: "travel_time", label: "Travel time", status: "unresolved", detail: `${range}; may exceed the ${hard}-hour limit.` });
  } else if (preferred !== null && hi > preferred) {
    checks.push({ id: "travel_time", label: "Travel time", status: "tension", detail: `${range}; longer than someone would like.` });
  } else {
    checks.push({ id: "travel_time", label: "Travel time", status: hasTravelSource ? "evidence" : "unresolved", detail: range });
  }

  // Stay type.
  const stay = option.stay.type;
  const stayLabel = labelOf(STAY_TYPES, stay);
  if (gc.stay.allowedTypes && !gc.stay.allowedTypes.includes(stay)) {
    checks.push({ id: "stay", label: "Stay", status: "violated", detail: `${stayLabel} isn’t acceptable to everyone.` });
  } else if (gc.stay.preferredTypes.length > 0 && !gc.stay.preferredTypes.includes(stay)) {
    checks.push({ id: "stay", label: "Stay", status: "tension", detail: `${stayLabel} isn’t everyone’s first choice.` });
  } else {
    checks.push({ id: "stay", label: "Stay", status: "validated", detail: `${stayLabel} works for everyone.` });
  }
  if (gc.stay.ownRoomRequired > 0) {
    checks.push({
      id: "own_room",
      label: "Own room",
      status: "unresolved",
      detail: `${gc.stay.ownRoomRequired === 1 ? "A traveler needs" : "Some travelers need"} their own room. Confirm the layout before booking.`,
    });
  }

  // Dates and length.
  checks.push(...dateChecks(option.nights, option.dates.start, option.dates.end, gc));

  // Needs: never satisfied on the model's word alone.
  checks.push(...needsChecks(option.needsAddressed, gc, integrity));

  // Costs, computed here.
  const costLines = toCostLines(option.costs, integrity);
  const cost = summarizeCosts(costLines, gc.participants);
  const fit = budgetFit(cost, gc.budget);
  checks.push(budgetCheck(fit, cost));
  if (cost.duplicates.length > 0) {
    checks.push({
      id: "duplicates",
      label: "Cost breakdown",
      status: "tension",
      detail: `Ignored ${cost.duplicates.length} repeated cost ${cost.duplicates.length === 1 ? "line" : "lines"} to avoid double-counting.`,
    });
  }

  // Remaining references (experiences, stay, overall) are cleaned for integrity tracking.
  for (const e of option.experiences) cleanRefs(e.sourceRefs, sourceCount, integrity);
  cleanRefs(option.stay.sourceRefs, sourceCount, integrity);
  cleanRefs(option.sourceRefs, sourceCount, integrity);

  return {
    verdict: checks.some((c) => c.status === "violated") ? "rejected" : "recommended",
    checks,
    costLines,
    cost,
    budgetFit: fit,
    integrity,
  };
}

function dateChecks(nights: number, start: string | null, end: string | null, gc: GroupConstraints): Check[] {
  const checks: Check[] = [];
  const { min, max } = gc.dates.nightsRange;
  checks.push({
    id: "length",
    label: "Trip length",
    status: nights >= min && nights <= max ? "validated" : "tension",
    detail: `${nights} ${nights === 1 ? "night" : "nights"}${nights < min || nights > max ? `; the group asked for ${min}–${max}` : ""}.`,
  });

  const hasDates = start !== null && end !== null && isCalendarDate(start) && isCalendarDate(end);
  if (hasDates && daysBetween(start, end) !== nights) {
    checks.push({ id: "dates", label: "Dates", status: "tension", detail: "The suggested dates don’t match the trip length." });
    return checks;
  }
  if (gc.dates.hardWindow) {
    const inside = hasDates && start >= gc.dates.hardWindow.start && end <= gc.dates.hardWindow.end;
    checks.push({
      id: "dates",
      label: "Dates",
      status: inside ? "validated" : hasDates ? "violated" : "unresolved",
      detail: inside
        ? `${start} to ${end}, within everyone’s non-negotiable dates.`
        : hasDates
          ? "Outside some travelers’ non-negotiable dates."
          : "No dates suggested; must fit the non-negotiable dates.",
    });
  } else if (gc.dates.window && hasDates) {
    const inside = start >= gc.dates.window.start && end <= gc.dates.window.end;
    checks.push({
      id: "dates",
      label: "Dates",
      status: inside ? "validated" : "tension",
      detail: inside ? `${start} to ${end}, within the group’s best window.` : "Outside the group’s best date window.",
    });
  } else {
    checks.push({ id: "dates", label: "Dates", status: "unresolved", detail: "Dates still to be decided." });
  }
  return checks;
}

function formatHours(h: number) {
  const rounded = Math.round(h * 2) / 2;
  return rounded < 1 ? "under 1 hr" : `${rounded} hr`;
}

// ---------------------------------------------------------------------------
// Itinerary
// ---------------------------------------------------------------------------

/** Most planned (non-optional) activities per day for each pace. */
export const PACE_ACTIVITY_LIMIT = { relaxed: 2, balanced: 3, packed: 5 } as const;
const MAX_SCHEDULED_MINUTES_PER_DAY = 13 * 60;

export type ItineraryValidation = {
  valid: boolean;
  checks: Check[];
  /** Problems the model can be asked to fix in one repair attempt. */
  repairable: string[];
  costLines: CostLine[];
  cost: CostSummary;
  budgetFit: BudgetFit;
  integrity: SourceIntegrity;
};

export function validateItinerary(
  itinerary: AiItinerary,
  gc: GroupConstraints,
  context: { nights: number; start: string | null; sourceCount: number },
): ItineraryValidation {
  const integrity: SourceIntegrity = { sourceCount: context.sourceCount, invalidRefs: 0 };
  const checks: Check[] = [];
  const repairable: string[] = [];

  // Structure: one entry per day, numbered 1..n, n = nights + 1.
  const expectedDays = context.nights + 1;
  const numbers = itinerary.days.map((d) => d.day);
  const sequential = numbers.every((n, i) => n === i + 1);
  if (!sequential || itinerary.days.length !== expectedDays) {
    const msg = `Use exactly ${expectedDays} days numbered 1 to ${expectedDays} (${context.nights} nights).`;
    checks.push({ id: "structure", label: "Days", status: "violated", detail: msg });
    repairable.push(msg);
  } else {
    checks.push({ id: "structure", label: "Days", status: "validated", detail: `${expectedDays} days for ${context.nights} nights.` });
  }

  // Pacing: planned activities per day, and total scheduled time.
  const limit = PACE_ACTIVITY_LIMIT[gc.interests.paceConsensus ?? "balanced"];
  const overPacked = itinerary.days.filter(
    (d) => d.items.filter((i) => i.kind === "activity" && !i.optional).length > limit,
  );
  const overScheduled = itinerary.days.filter(
    (d) => d.items.filter((i) => !i.optional).reduce((t, i) => t + (i.durationMinutes ?? 0), 0) > MAX_SCHEDULED_MINUTES_PER_DAY,
  );
  if (overPacked.length > 0 || overScheduled.length > 0) {
    const days = [...new Set([...overPacked, ...overScheduled].map((d) => d.day))].sort((a, b) => a - b);
    const msg = `Day ${days.join(", ")} ${days.length === 1 ? "is" : "are"} too full: at most ${limit} planned activities and ${MAX_SCHEDULED_MINUTES_PER_DAY / 60} scheduled hours per day. Make extras optional.`;
    checks.push({ id: "pace", label: "Pace", status: "violated", detail: msg });
    repairable.push(msg);
  } else {
    checks.push({ id: "pace", label: "Pace", status: "validated", detail: `At most ${limit} planned activities a day, with downtime.` });
  }

  // Travel days: the first and last day should include getting there and back.
  const firstHasTravel = itinerary.days[0]?.items.some((i) => i.kind === "travel");
  const lastHasTravel = itinerary.days.at(-1)?.items.some((i) => i.kind === "travel");
  if (!firstHasTravel || !lastHasTravel) {
    const msg = "Include travel to the destination on day 1 and the trip home on the last day.";
    checks.push({ id: "travel", label: "Travel days", status: "violated", detail: msg });
    repairable.push(msg);
  } else {
    checks.push({ id: "travel", label: "Travel days", status: "validated", detail: "Travel there and back is scheduled." });
  }

  // Dates, when the option had them.
  if (context.start && isCalendarDate(context.start)) {
    const wrong = itinerary.days.filter((d) => d.date !== null && daysBetween(context.start!, d.date) !== d.day - 1);
    if (wrong.length > 0) {
      const msg = `Day dates must run consecutively from ${context.start}.`;
      checks.push({ id: "dates", label: "Dates", status: "violated", detail: msg });
      repairable.push(msg);
    }
  }

  // Needs: meals must account for dietary needs; still unverified.
  checks.push(
    ...needsChecks(
      [...gc.needs.dietary, ...gc.needs.accessibility]
        .filter((id) => itinerary.mealPlan.toLowerCase().includes(labelOf(DIETARY as never, id as never).toLowerCase()))
        .map((id) => ({ need: id, how: "Mentioned in the meal plan", sourceRefs: [] })),
      gc,
      integrity,
    ),
  );

  for (const d of itinerary.days) for (const i of d.items) cleanRefs(i.sourceRefs, context.sourceCount, integrity);

  // Costs.
  const costLines = toCostLines(itinerary.costs, integrity);
  const cost = summarizeCosts(costLines, gc.participants);
  const fit = budgetFit(cost, gc.budget);
  const budget = budgetCheck(fit, cost);
  checks.push(budget);
  if (fit === "over_hard") repairable.push("The estimated cost per person is over the hard budget limit; choose cheaper options.");

  return {
    valid: !checks.some((c) => c.status === "violated"),
    checks,
    repairable,
    costLines,
    cost,
    budgetFit: fit,
    integrity,
  };
}
