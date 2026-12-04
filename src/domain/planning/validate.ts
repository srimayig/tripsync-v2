import { daysBetween, isCalendarDate } from "@/domain/calendar";
import { ACCESSIBILITY, DIETARY, STAY_TYPES, TRANSPORT_MODES, labelOf } from "@/domain/checkin/options";
import type { AiCostLine, AiItinerary, AiOption } from "./ai-schemas";
import type { GroupConstraints } from "./constraints";
import { budgetFit, dollarsToCents, summarizeCosts, type BudgetFit, type CostLine, type CostSummary } from "./costs";
import { checkLogistics } from "./logistics";

/**
 * Independent validation of AI proposals. The model's own claims are never
 * taken as proof:
 *   validated  – code checked it against the group's constraints
 *   evidence   – a retrieved source supports it (still not a guarantee)
 *   planned    – the plan says how it's handled, but nothing verifies it
 *   unresolved – can't be confirmed either way
 *   tension    – a preference isn't met (hard constraints still hold)
 *   violated   – breaks a hard constraint; the proposal is rejected
 * Needs (dietary, accessibility) are never "validated": at most planned or
 * source-supported, always to be confirmed before booking.
 */

export type CheckStatus = "validated" | "evidence" | "planned" | "unresolved" | "tension" | "violated";
export type Check = { id: string; label: string; status: CheckStatus; detail: string };

// ---------------------------------------------------------------------------
// Evidence: does a cited source actually support the claim it's attached to?
// ---------------------------------------------------------------------------

export type EvidenceSource = { ref: number; title: string; excerpts?: string[] };

export type SourceIntegrity = {
  /** Number of real sources retrieved for this generation (refs are 1..n). */
  sourceCount: number;
  /** References to sources that don't exist (fabricated), removed. */
  invalidRefs: number;
  /** References to real sources that don't support the claim, removed. */
  unsupportedRefs: number;
};

export type EvidenceContext = {
  sources: Map<number, Set<string>>;
  /** Words too generic to count as support (e.g. the destination's name). */
  ignore: Set<string>;
  integrity: SourceIntegrity;
};

const STOPWORDS = new Set(
  "about above after again along also around away back been before being below best between both could does down during each even every from have here into just like local make many more most much near nearby only other over plus same some such than that their them then there these they this those through trip group very what when where which while with within without would your night nights days".split(
    " ",
  ),
);

/** Significant words of a text: lowercase, ≥4 letters, not stopwords, rough singular. */
export function keywords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 4 || STOPWORDS.has(raw) || /^\d+$/.test(raw)) continue;
    out.add(raw.length > 4 && raw.endsWith("s") && !raw.endsWith("ss") ? raw.slice(0, -1) : raw);
  }
  return out;
}

export function evidenceContext(sources: EvidenceSource[], ignoreText: string[] = []): EvidenceContext {
  return {
    sources: new Map(sources.map((s) => [s.ref, keywords([s.title, ...(s.excerpts ?? [])].join(" "))])),
    ignore: keywords(ignoreText.join(" ")),
    integrity: { sourceCount: sources.length, invalidRefs: 0, unsupportedRefs: 0 },
  };
}

/**
 * Keeps a citation only if the source exists AND its title or the research
 * text attributed to it shares a significant word with the claim (beyond the
 * destination's own name). A provider-supplied link is not, by itself,
 * evidence for whatever it's attached to.
 */
export function supportingRefs(refs: number[], claim: string, ctx: EvidenceContext): number[] {
  const claimWords = [...keywords(claim)].filter((w) => !ctx.ignore.has(w));
  const kept: number[] = [];
  for (const r of new Set(refs)) {
    const words = Number.isInteger(r) ? ctx.sources.get(r) : undefined;
    if (!words) {
      ctx.integrity.invalidRefs += 1;
      continue;
    }
    if (claimWords.some((w) => words.has(w))) kept.push(r);
    else ctx.integrity.unsupportedRefs += 1;
  }
  return kept;
}

/** Converts AI cost lines to domain lines with supported refs and honest evidence. */
export function toCostLines(lines: AiCostLine[], ctx: EvidenceContext): CostLine[] {
  return lines.map((l) => {
    const sourceRefs = supportingRefs(l.sourceRefs, `${l.label} ${l.note}`, ctx);
    const amountCents = dollarsToCents(l.amountUsd);
    // "source_supported" without a supporting source is just an estimate; no amount is unknown.
    const evidence =
      amountCents === null || l.evidence === "unknown"
        ? "unknown"
        : l.evidence === "source_supported" && sourceRefs.length === 0
          ? "estimated"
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

/** A validated line's evidence, refs and amount, in the AI schema's terms. */
function aiEvidence(line: CostLine): Pick<AiCostLine, "evidence" | "sourceRefs" | "amountUsd"> {
  return {
    evidence: line.evidence === "source_supported" || line.evidence === "estimated" ? line.evidence : "unknown",
    sourceRefs: line.sourceRefs,
    amountUsd: line.amountCents === null ? null : line.amountCents / 100,
  };
}

const matches = (a: string, b: string) => {
  const x = a.toLowerCase().trim();
  const y = b.toLowerCase().trim();
  return x.length > 0 && y.length > 0 && (x.includes(y) || y.includes(x));
};

export function budgetCheck(fit: BudgetFit, summary: CostSummary): Check {
  const detail =
    fit === "unknown"
      ? `Not every cost is known (${[...summary.missingCategories, ...summary.unknownLines.map((l) => l.label)]
          .slice(0, 3)
          .join(", ")}), so fit with everyone’s budget can’t be confirmed.`
      : fit === "over_hard"
        ? "Estimated cost is over at least one traveler’s hard limit."
        : fit === "fits"
          ? "Based on estimated costs, within every traveler’s budget (checked privately)."
          : "Based on estimated costs, within every hard limit but above someone’s preferred budget.";
  return {
    id: "budget",
    label: "Budget",
    status: fit === "over_hard" ? "violated" : fit === "unknown" ? "unresolved" : fit === "fits" ? "validated" : "tension",
    detail,
  };
}

type NeedClaim = { need: string; how: string; sourceRefs: number[] };

/**
 * One check per required need. A plan saying how it handles a need is
 * "planned"; a supporting source makes it "evidence". Neither is verified,
 * and every need is a hard requirement, so the detail always says to confirm.
 */
function needsChecks(claims: NeedClaim[], gc: GroupConstraints, ctx: EvidenceContext): { checks: Check[]; cleaned: NeedClaim[] } {
  const required = [
    ...gc.needs.dietary.map((id) => ({ id, label: labelOf(DIETARY, id) })),
    ...gc.needs.accessibility.map((id) => ({ id, label: labelOf(ACCESSIBILITY, id) })),
  ];
  const cleaned = claims.map((c) => {
    const label = [...DIETARY, ...ACCESSIBILITY].find((n) => n.id === c.need)?.label ?? c.need;
    return { ...c, sourceRefs: supportingRefs(c.sourceRefs, `${label} ${c.how}`, ctx) };
  });
  const checks = required.map(({ id, label }): Check => {
    const claim = cleaned.find((n) => n.need === id);
    if (!claim) {
      return { id: `need:${id}`, label, status: "unresolved", detail: "Not addressed in this plan yet. Confirm before booking." };
    }
    return claim.sourceRefs.length > 0
      ? { id: `need:${id}`, label, status: "evidence", detail: `Planned: ${claim.how} A source mentions this; not verified, so confirm before booking.` }
      : { id: `need:${id}`, label, status: "planned", detail: `Planned: ${claim.how} Not independently verified; confirm before booking.` };
  });
  return { checks, cleaned };
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export type OptionValidation = {
  verdict: "recommended" | "rejected";
  checks: Check[];
  costLines: CostLine[];
  cost: CostSummary;
  budgetFit: BudgetFit;
  integrity: SourceIntegrity;
  /** The option with every citation reduced to supporting sources only. */
  cleaned: AiOption;
};

export function validateOption(option: AiOption, gc: GroupConstraints, sources: EvidenceSource[]): OptionValidation {
  const ctx = evidenceContext(sources, [option.destination, option.region]);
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

  // Transport mode: only a non-negotiable makes a mode mandatory or excluded.
  const mode = option.transport.mode;
  const modeLabel = labelOf(TRANSPORT_MODES, mode);
  if (gc.transport.allowedModes && !gc.transport.allowedModes.includes(mode)) {
    checks.push({ id: "transport", label: "Getting there", status: "violated", detail: `${modeLabel} is ruled out by a traveler’s non-negotiable.` });
  } else if (gc.transport.preferredModes.length > 0 && !gc.transport.preferredModes.includes(mode)) {
    checks.push({ id: "transport", label: "Getting there", status: "tension", detail: `${modeLabel} isn’t a way of traveling everyone picked (a preference, not a requirement).` });
  } else {
    checks.push({ id: "transport", label: "Getting there", status: "validated", detail: `${modeLabel} fits everyone’s transport choices.` });
  }

  // Travel time: an estimate, so at best evidence-backed, never "validated".
  const lo = Math.min(option.transport.oneWayHoursMin, option.transport.oneWayHoursMax);
  const hi = Math.max(option.transport.oneWayHoursMin, option.transport.oneWayHoursMax);
  const transportRefs = supportingRefs(option.transport.sourceRefs, `${modeLabel} ${option.transport.detail}`, ctx);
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
    checks.push({ id: "travel_time", label: "Travel time", status: transportRefs.length > 0 ? "evidence" : "unresolved", detail: range });
  }

  // Stay type.
  const stay = option.stay.type;
  const stayLabel = labelOf(STAY_TYPES, stay);
  const stayRefs = supportingRefs(option.stay.sourceRefs, `${stayLabel} ${option.stay.detail}`, ctx);
  if (gc.stay.allowedTypes && !gc.stay.allowedTypes.includes(stay)) {
    checks.push({ id: "stay", label: "Stay", status: "violated", detail: `${stayLabel} is ruled out by a traveler’s non-negotiable.` });
  } else if (gc.stay.preferredTypes.length > 0 && !gc.stay.preferredTypes.includes(stay)) {
    checks.push({ id: "stay", label: "Stay", status: "tension", detail: `${stayLabel} isn’t a kind of stay everyone picked (a preference).` });
  } else {
    checks.push({ id: "stay", label: "Stay", status: "validated", detail: `${stayLabel} fits everyone’s choices.` });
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
  const needs = needsChecks(option.needsAddressed, gc, ctx);
  checks.push(...needs.checks);

  // Costs, computed here.
  const costLines = toCostLines(option.costs, ctx);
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

  const cleaned: AiOption = {
    ...option,
    experiences: option.experiences.map((e) => ({ ...e, sourceRefs: supportingRefs(e.sourceRefs, `${e.name} ${e.detail}`, ctx) })),
    transport: { ...option.transport, sourceRefs: transportRefs },
    stay: { ...option.stay, sourceRefs: stayRefs },
    // Stored with the validated evidence, never the model's own claim.
    costs: option.costs.map((c, i) => ({ ...c, ...aiEvidence(costLines[i]) })),
    needsAddressed: option.needsAddressed.map((n, i) => ({ ...n, sourceRefs: needs.cleaned[i].sourceRefs })),
    sourceRefs: supportingRefs(option.sourceRefs, `${option.summary} ${option.whyItFits.join(" ")}`, ctx),
  };

  return {
    verdict: checks.some((c) => c.status === "violated") ? "rejected" : "recommended",
    checks,
    costLines,
    cost,
    budgetFit: fit,
    integrity: ctx.integrity,
    cleaned,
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
export const MAX_SCHEDULED_MINUTES_PER_DAY = 13 * 60;

/**
 * Item kinds that don't fill the day: the overnight stay (lodging, not an
 * activity) and free time (the downtime plans are asked to leave).
 */
const UNSCHEDULED_KINDS: ReadonlySet<string> = new Set(["stay", "free_time"]);

type PacedItem = { kind: string; optional: boolean; durationMinutes: number | null };

/** Planned (non-optional) activities and scheduled minutes for one day's items. */
export function dayLoad(items: readonly PacedItem[]) {
  const planned = items.filter((i) => !i.optional);
  return {
    activities: planned.filter((i) => i.kind === "activity").length,
    minutes: planned.filter((i) => !UNSCHEDULED_KINDS.has(i.kind)).reduce((t, i) => t + (i.durationMinutes ?? 0), 0),
  };
}

/** The pace check for a whole plan: too many planned activities or scheduled hours on any day. */
export function paceCheck(days: readonly { day: number; items: readonly PacedItem[] }[], gc: GroupConstraints): Check {
  const limit = PACE_ACTIVITY_LIMIT[gc.interests.paceConsensus ?? "balanced"];
  const full = days
    .filter((d) => {
      const load = dayLoad(d.items);
      return load.activities > limit || load.minutes > MAX_SCHEDULED_MINUTES_PER_DAY;
    })
    .map((d) => d.day)
    .sort((a, b) => a - b);
  if (full.length === 0) {
    return { id: "pace", label: "Pace", status: "validated", detail: `At most ${limit} planned activities a day, with downtime.` };
  }
  const detail = `Day ${full.join(", ")} ${full.length === 1 ? "is" : "are"} too full: at most ${limit} planned activities and ${MAX_SCHEDULED_MINUTES_PER_DAY / 60} scheduled hours per day. Make extras optional.`;
  return { id: "pace", label: "Pace", status: "violated", detail };
}

/** Allowances kept from the getaway estimate when the itinerary omits them. */
export const CARRIED_CATEGORIES = ["contingency", "fees"] as const;
export const CARRIED_NOTE = "Carried over from the getaway estimate.";

/**
 * Adds the estimate's contingency and fee lines to an itinerary that left
 * those categories out entirely, so allowances don't silently disappear.
 * A category the itinerary does price (even differently) is its own,
 * explained change, and is compared on the Budget page.
 */
export function carryOverAllowances(itinerary: CostLine[], estimate: CostLine[]): CostLine[] {
  const present = new Set(itinerary.map((l) => l.category));
  const carried = estimate
    .filter((l) => (CARRIED_CATEGORIES as readonly string[]).includes(l.category) && !present.has(l.category))
    .map((l) => ({ ...l, sourceRefs: [], note: CARRIED_NOTE }));
  return [...itinerary, ...carried];
}

export type ItineraryValidation = {
  valid: boolean;
  checks: Check[];
  /** Problems the model can be asked to fix in one repair attempt. */
  repairable: string[];
  costLines: CostLine[];
  cost: CostSummary;
  budgetFit: BudgetFit;
  integrity: SourceIntegrity;
  /** The itinerary with every citation reduced to supporting sources only. */
  cleaned: AiItinerary;
};

export function validateItinerary(
  itinerary: AiItinerary,
  gc: GroupConstraints,
  context: {
    nights: number;
    start: string | null;
    sources: EvidenceSource[];
    /** Destination words, which don't count as evidence. */
    place?: string[];
    /** Cost lines of the getaway estimate this itinerary develops. */
    estimate?: CostLine[];
  },
): ItineraryValidation {
  const ctx = evidenceContext(context.sources, context.place ?? []);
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
  const pace = paceCheck(itinerary.days, gc);
  checks.push(pace);
  if (pace.status === "violated") repairable.push(pace.detail);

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

  // Needs: what the itinerary says it does for each, never treated as verified.
  const needs = needsChecks(itinerary.needsAddressed, gc, ctx);
  checks.push(...needs.checks);

  const days = itinerary.days.map((d) => ({
    ...d,
    items: d.items.map((i) => ({ ...i, sourceRefs: supportingRefs(i.sourceRefs, `${i.title} ${i.details}`, ctx) })),
  }));

  // Costs, with allowances carried over from the estimate.
  const own = toCostLines(itinerary.costs, ctx);
  const costLines = context.estimate ? carryOverAllowances(own, context.estimate) : own;
  const cost = summarizeCosts(costLines, gc.participants);
  const fit = budgetFit(cost, gc.budget);
  checks.push(budgetCheck(fit, cost));
  if (fit === "over_hard") repairable.push("The estimated cost per person is over a traveler’s hard budget; choose cheaper options.");

  // Where to stay and how to get around: firm limits, and agreement with the lodging line.
  const logistics = checkLogistics(itinerary, gc, costLines);
  checks.push(...logistics.checks);
  repairable.push(...logistics.repairable);

  return {
    valid: !checks.some((c) => c.status === "violated"),
    checks,
    repairable,
    costLines,
    cost,
    budgetFit: fit,
    integrity: ctx.integrity,
    cleaned: {
      ...itinerary,
      ...logistics.cleaned,
      days,
      costs: itinerary.costs.map((c, i) => ({ ...c, ...aiEvidence(own[i]) })),
      needsAddressed: itinerary.needsAddressed.map((n, i) => ({ ...n, sourceRefs: needs.cleaned[i].sourceRefs })),
    },
  };
}
