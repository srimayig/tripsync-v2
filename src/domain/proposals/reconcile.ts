import { ACCESSIBILITY, DIETARY, STAY_TYPES, TRANSPORT_MODES, labelOf } from "@/domain/checkin/options";
import type { GroupConstraints } from "@/domain/planning/constraints";
import {
  BUDGET_FIT_COPY,
  COST_CATEGORIES,
  COST_CATEGORY_LABEL,
  budgetFit,
  summarizeCosts,
  type BudgetFit,
  type CostCategory,
  type CostSummary,
} from "@/domain/planning/costs";
import { MAX_SCHEDULED_MINUTES_PER_DAY as MAX_SCHEDULED_MINUTES, PACE_ACTIVITY_LIMIT, budgetCheck, dayLoad, paceCheck, type Check } from "@/domain/planning/validate";
import { applyChange, changedItems, touchedDays, type Change, type ChangeError, type PlanState } from "./change";

/**
 * Continuous group constraint reconciliation.
 *
 * Evaluates a proposed change against the latest constraints of every
 * checked-in traveler, deterministically. Input includes private data (each
 * binding budget limit, hard requirements); OUTPUT IS GROUP-SAFE: plan
 * totals, fixed conflict codes with application-authored wording, and the
 * group's non-private requirements (needs are listed without who has them,
 * as in toGroupView). It never says whose limit was hit, by how much, or
 * what amount would fit, so no traveler's budget can be read from it.
 *
 * Residual risk: anyone can compare plan totals with the fit result across
 * proposals to narrow down the strictest limit. Proposal creation is
 * rate-limited in the database for that reason, and there is no free
 * "preview" of a change's impact.
 */

export type Severity = "blocking" | "warning" | "info";

export type ConflictCode =
  | "hard_budget"
  | "preferred_budget"
  | "costs_unknown"
  | "contingency_removed"
  | "pace"
  | "day_overfull"
  | "missing_travel"
  | "transport_mode"
  | "travel_time"
  | "travel_time_preferred"
  | "stay_type"
  | "stay_type_preferred"
  | "own_room"
  | "dietary"
  | "accessibility"
  | "not_checked_in"
  | "plan_check_failed";

export type Conflict = { code: ConflictCode; severity: Severity; title: string; detail: string };

export type Totals = {
  perPersonCents: number;
  groupTotalCents: number;
  completeness: "complete" | "partial";
  fit: BudgetFit;
  unknownCount: number;
};

export type CategoryChange = {
  category: CostCategory;
  beforeCents: number;
  afterCents: number;
  beforeUnknown: boolean;
  afterUnknown: boolean;
};

export type Evaluation = {
  status: "compatible" | "needs_attention" | "conflict";
  participants: number;
  before: Totals;
  after: Totals;
  /** Per-person amounts by category, for categories that have any line. */
  categories: CategoryChange[];
  conflicts: Conflict[];
  /** Cost lines in the changed plan with no estimate. */
  unknowns: string[];
};


function totals(s: CostSummary, fit: BudgetFit): Totals {
  return {
    perPersonCents: s.perPersonCents,
    groupTotalCents: s.groupTotalCents,
    completeness: s.completeness,
    fit,
    unknownCount: s.unknownLines.length + s.missingCategories.length,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Activities per day (not optional), and scheduled minutes per day (same rule as validation). */
function load(plan: PlanState, day: number) {
  return dayLoad(plan.items.filter((i) => i.day === day));
}

/** The plan's days with their items, for the shared pace check. */
function daysOf(plan: PlanState) {
  return plan.days.map((d) => ({ day: d.day, items: plan.items.filter((i) => i.day === d.day) }));
}

export type EvaluateInput = {
  base: PlanState;
  change: Change;
  author: "traveler" | "ai";
  constraints: GroupConstraints;
  /** Trip members who haven't submitted a check-in (their constraints are unknown). */
  notCheckedIn: number;
};

export type EvaluateResult = { ok: true; plan: PlanState; evaluation: Evaluation } | { ok: false; error: ChangeError };

export function evaluateChange({ base, change, author, constraints: gc, notCheckedIn }: EvaluateInput): EvaluateResult {
  const applied = applyChange(base, change, author);
  if (!applied.ok) return applied;
  const plan = applied.plan;
  const participants = gc.participants;

  const beforeCost = summarizeCosts(base.costs, participants);
  const afterCost = summarizeCosts(plan.costs, participants);
  const beforeFit = budgetFit(beforeCost, gc.budget);
  const afterFit = budgetFit(afterCost, gc.budget);
  const conflicts: Conflict[] = [];
  const add = (code: ConflictCode, severity: Severity, title: string, detail: string) =>
    conflicts.push({ code, severity, title, detail });

  // --- Budget (checked privately; wording never reveals a limit) ----------
  if (afterFit === "over_hard") {
    add(
      "hard_budget",
      "blocking",
      "Over a traveler’s firm budget",
      beforeFit === "over_hard"
        ? "The plan is still over at least one traveler’s firm budget with this change, so it can’t be applied."
        : "With this change, the estimated cost is over at least one traveler’s firm budget, so it can’t be applied. Look for a more affordable alternative.",
    );
  } else if ((afterFit === "stretch" || afterFit === "over_preferred") && afterFit !== beforeFit) {
    add("preferred_budget", "warning", BUDGET_FIT_COPY[afterFit].label, BUDGET_FIT_COPY[afterFit].detail);
  }
  if (afterCost.completeness === "partial") {
    add(
      "costs_unknown",
      "warning",
      "Some costs are unknown",
      `${plural(afterCost.unknownLines.length + afterCost.missingCategories.length, "cost isn’t", "costs aren’t")} estimated, so TripSync can’t confirm this fits everyone’s budget.`,
    );
  }
  if (beforeCost.byCategory.contingency.perPersonCents > 0 && afterCost.byCategory.contingency.perPersonCents === 0) {
    add("contingency_removed", "warning", "No buffer left", "This removes the buffer for surprises. Real prices often run higher than estimates.");
  }

  // --- Pacing and structure -----------------------------------------------
  const limit = PACE_ACTIVITY_LIMIT[gc.interests.paceConsensus ?? "balanced"];
  for (const d of touchedDays(change)) {
    const was = load(base, d);
    const now = load(plan, d);
    if (now.activities > limit && now.activities > was.activities) {
      add("pace", "warning", `Day ${d} gets busy`, `${plural(now.activities, "planned activity", "planned activities")}; the group’s pace suits at most ${limit}. Consider making something optional.`);
    }
    if (now.minutes > MAX_SCHEDULED_MINUTES && now.minutes > was.minutes) {
      add("day_overfull", "warning", `Day ${d} is overscheduled`, `More than ${MAX_SCHEDULED_MINUTES / 60} hours are scheduled.`);
    }
  }
  const firstDay = plan.days[0]?.day;
  const lastDay = plan.days.at(-1)?.day;
  const hasTravel = (p: PlanState, d: number | undefined) => p.items.some((i) => i.day === d && i.kind === "travel");
  if ((hasTravel(base, firstDay) && !hasTravel(plan, firstDay)) || (hasTravel(base, lastDay) && !hasTravel(plan, lastDay))) {
    add("missing_travel", "warning", "Travel leg missing", "Getting there or getting home is no longer in the plan.");
  }

  // --- Hard requirements for travel and stays ------------------------------
  for (const { item } of changedItems(change)) {
    if (item.kind === "travel" && item.transportMode) {
      const label = labelOf(TRANSPORT_MODES, item.transportMode);
      if (gc.transport.allowedModes && !gc.transport.allowedModes.includes(item.transportMode)) {
        add("transport_mode", "blocking", `${label} doesn’t work for everyone`, `At least one traveler can’t travel this way, so it can’t be applied.`);
      }
    }
    if (item.kind === "travel" && item.oneWayHours != null) {
      if (gc.transport.maxHoursHard !== null && item.oneWayHours > gc.transport.maxHoursHard) {
        add("travel_time", "blocking", "Travel time too long", `About ${item.oneWayHours} hours is longer than a traveler’s firm limit (${gc.transport.maxHoursHard} hours).`);
      } else if (gc.transport.maxHoursPreferred !== null && item.oneWayHours > gc.transport.maxHoursPreferred) {
        add("travel_time_preferred", "warning", "Longer travel than preferred", `About ${item.oneWayHours} hours is more than someone would like (${gc.transport.maxHoursPreferred} hours).`);
      }
    }
    if (item.kind === "stay" && item.stayType) {
      const label = labelOf(STAY_TYPES, item.stayType);
      if (gc.stay.allowedTypes && !gc.stay.allowedTypes.includes(item.stayType)) {
        add("stay_type", "blocking", `A ${label.toLowerCase()} doesn’t work for everyone`, "At least one traveler can’t stay this way, so it can’t be applied.");
      } else if (!gc.stay.preferredTypes.includes(item.stayType)) {
        add("stay_type_preferred", "warning", "Not everyone’s preferred stay", `Not everyone listed a ${label.toLowerCase()} as a stay they’d like.`);
      }
      if (gc.stay.ownRoomRequired > 0) {
        add("own_room", "warning", "Room arrangement to confirm", "Someone needs their own room. Confirm the new stay has enough rooms.");
      }
    }
  }

  // --- Needs: listed as the group's requirements, never per traveler -------
  const changed = changedItems(change);
  if (gc.needs.dietary.length > 0 && changed.some((c) => c.item.kind === "meal")) {
    add("dietary", "warning", "Check dietary needs", `Confirm the new meal works for the group’s needs: ${gc.needs.dietary.map((id) => labelOf(DIETARY, id)).join(", ")}. Nothing here is verified.`);
  }
  if (gc.needs.accessibility.length > 0 && changed.some((c) => c.item.kind !== "meal")) {
    add("accessibility", "warning", "Check accessibility", `Confirm the change works for the group’s needs: ${gc.needs.accessibility.map((id) => labelOf(ACCESSIBILITY, id)).join(", ")}. Nothing here is verified.`);
  }
  if (notCheckedIn > 0) {
    add("not_checked_in", "info", "Not everyone has checked in", `${plural(notCheckedIn, "traveler hasn’t", "travelers haven’t")} checked in, so their constraints aren’t included yet.`);
  }

  const categories: CategoryChange[] = COST_CATEGORIES.filter(
    (c) => beforeCost.byCategory[c].lines > 0 || afterCost.byCategory[c].lines > 0,
  ).map((c) => ({
    category: c,
    beforeCents: beforeCost.byCategory[c].perPersonCents,
    afterCents: afterCost.byCategory[c].perPersonCents,
    beforeUnknown: beforeCost.byCategory[c].unknown,
    afterUnknown: afterCost.byCategory[c].unknown,
  }));

  const status = conflicts.some((c) => c.severity === "blocking")
    ? "conflict"
    : conflicts.some((c) => c.severity === "warning")
      ? "needs_attention"
      : "compatible";

  return {
    ok: true,
    plan,
    evaluation: {
      status,
      participants,
      before: totals(beforeCost, beforeFit),
      after: totals(afterCost, afterFit),
      categories,
      conflicts,
      unknowns: afterCost.unknownLines.map((l) => l.label),
    },
  };
}

export const blocks = (e: Evaluation) => e.status === "conflict";

/**
 * Checks stored with an itinerary version created by a change: the base
 * version's need checks carry over; budget, pace and travel are recomputed.
 */
export function checksForAppliedPlan(baseChecks: Check[], plan: PlanState, gc: GroupConstraints): Check[] {
  const cost = summarizeCosts(plan.costs, gc.participants);
  const fit = budgetFit(cost, gc.budget);
  const limit = PACE_ACTIVITY_LIMIT[gc.interests.paceConsensus ?? "balanced"];
  const busy = plan.days.filter((d) => load(plan, d.day).activities > limit).map((d) => d.day);
  const travelOk =
    plan.items.some((i) => i.day === plan.days[0]?.day && i.kind === "travel") &&
    plan.items.some((i) => i.day === plan.days.at(-1)?.day && i.kind === "travel");
  return [
    ...baseChecks.filter((c) => !["budget", "pace", "travel"].includes(c.id)),
    busy.length > 0
      ? { id: "pace", label: "Pace", status: "tension", detail: `Day ${busy.join(", ")} has more than ${limit} planned activities.` }
      : { id: "pace", label: "Pace", status: "validated", detail: `At most ${limit} planned activities a day.` },
    travelOk
      ? { id: "travel", label: "Travel days", status: "validated", detail: "Travel there and back is scheduled." }
      : { id: "travel", label: "Travel days", status: "tension", detail: "Getting there or home isn’t scheduled." },
    budgetCheck(fit, cost),
  ];
}

export type PlanAssessment = {
  /** False while the plan breaks a firm constraint or failed a check. */
  approvable: boolean;
  fit: BudgetFit;
  completeness: "complete" | "partial";
  /** Cost lines nobody could estimate (labels only). */
  unknowns: string[];
  /** Group-safe reasons the plan can't be approved yet. */
  blocking: Conflict[];
};

/**
 * Whether the current plan can be approved, re-checked against everyone's
 * CURRENT constraints (deterministic, no AI). Firm budgets are recomputed;
 * checks the plan already failed (and a plan that failed validation) block.
 * Approvable means nothing firm is known to be broken: it is not verified
 * feasibility, and unknown costs stay unknown.
 */
export function assessPlan(args: {
  plan: PlanState;
  status: "valid" | "needs_review";
  storedChecks: Check[];
  constraints: GroupConstraints;
}): PlanAssessment {
  const cost = summarizeCosts(args.plan.costs, args.constraints.participants);
  const fit = budgetFit(cost, args.constraints.budget);
  const blocking: Conflict[] = [];
  if (fit === "over_hard") {
    blocking.push({
      code: "hard_budget",
      severity: "blocking",
      title: "Over a traveler’s firm budget",
      detail: "The estimated cost is over at least one traveler’s firm budget. Propose a change before approving.",
    });
  }
  // A stored pace failure is re-checked on the plan as it stands, with the
  // same deterministic rule; it stops blocking only if the plan now passes.
  // Every other stored failure still blocks.
  const violated = args.storedChecks.filter((c) => c.status === "violated");
  const paceNowPasses = paceCheck(daysOf(args.plan), args.constraints).status === "validated";
  const remaining = violated.filter((c) => !(c.id === "pace" && paceNowPasses));
  const failed = remaining.filter((c) => c.id !== "budget");
  const clearedOnRecheck = violated.length > 0 && remaining.length === 0;
  if ((args.status === "needs_review" && !clearedOnRecheck) || failed.length > 0) {
    blocking.push({
      code: "plan_check_failed",
      severity: "blocking",
      title: "The plan failed one of TripSync’s checks",
      detail: failed.length > 0 ? `Needs attention first: ${failed.map((c) => c.label).join(", ")}.` : "Review the flagged items and propose a change before approving.",
    });
  }
  return {
    approvable: blocking.length === 0,
    fit,
    completeness: cost.completeness,
    unknowns: [...cost.unknownLines.map((l) => l.label), ...cost.missingCategories.map((c) => COST_CATEGORY_LABEL[c])],
    blocking,
  };
}
