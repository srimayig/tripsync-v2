import "server-only";
import { plannedCalls, runAlternativesPipeline } from "@/ai/pipeline";
import { worstCaseMicros } from "@/ai/pricing";
import { alternativesPrompt, type AlternativeGoal } from "@/ai/prompts";
import { toAiBrief } from "@/domain/planning/constraints";
import { SOFT_BUDGET_STRETCH, roundEstimate } from "@/domain/planning/costs";
import { snapshotRevision } from "@/domain/planning/freshness";
import { privacyContext, redactDeep } from "@/domain/planning/privacy";
import { describeOp, type PlanState } from "@/domain/proposals/change";
import { changeFromAi } from "@/domain/proposals/from-ai";
import { evaluateChange, type Evaluation } from "@/domain/proposals/reconcile";
import { planOf, type ProposalView } from "@/server/collaboration/queries";
import { groupOf } from "@/server/collaboration/service";
import type { ItineraryView } from "@/server/planning/queries";
import { createPlanLogger } from "./log";
import { THINKING_ALLOWANCE, begin, provider, recorder, refuse, runGuarded, type PlanResult, type PlanningDeps } from "./service";

/**
 * "Always a plan B": AI-suggested alternatives to a proposed change.
 *
 * Gates, in order, before any spend: the caller is a member; the proposal is
 * open, a member's own, on the current plan version, and hasn't had
 * alternatives yet (so an accidental second click can't pay twice); AI is
 * available; the group has constraints to check against; the reservation
 * and limits pass in the database. Then ONE ungrounded structured call.
 * Every suggestion is converted to structured operations, applied to the
 * current plan and re-checked deterministically; only suggestions that
 * don't break a firm constraint are kept, as SUGGESTIONS: nothing changes
 * until a member adopts one and everyone approves it.
 */

export type AlternativesDeps = Pick<PlanningDeps, "store" | "getProvider" | "getRole" | "deadlineMs" | "logger"> & {
  getProposal: (proposalId: string) => Promise<(ProposalView & { tripId: string }) | null>;
  getLatestItinerary: (tripId: string) => Promise<ItineraryView | null>;
};

export const MAX_ALTERNATIVES = 2;

function withoutBudget<T extends { maxBudgetPerPersonUsd: unknown }>(r: T): Omit<T, "maxBudgetPerPersonUsd"> {
  const { maxBudgetPerPersonUsd: _omit, ...rest } = r;
  void _omit;
  return rest;
}

const goalTitle: Record<AlternativeGoal, string> = {
  compatible: "compatible alternatives",
  cheaper: "more affordable options",
  rebalance: "a rebalanced day",
};

function planForPrompt(plan: PlanState) {
  return {
    days: plan.days.map((d) => ({
      day: d.day,
      items: plan.items.filter((i) => i.day === d.day).map((i) => ({ position: i.position, slot: i.slot, kind: i.kind, title: i.title })),
    })),
    costs: plan.costs.map((c) => ({
      category: c.category,
      label: c.label,
      allocation: c.allocation,
      amountUsd: c.amountCents === null ? null : Math.round(c.amountCents / 100),
    })),
  };
}

/** Model text without trailing punctuation, so joined sentences read cleanly. */
const bare = (s: string) => s.trim().replace(/[\s.;:,!]+$/u, "");
const sentence = (label: string, list: string[]) => {
  const items = list.map(bare).filter(Boolean);
  return items.length > 0 ? ` ${label}: ${items.join("; ")}.` : "";
};
const describe = (summary: string, tradeoffs: string[], toConfirm: string[]) =>
  `${bare(summary)}.${sentence("Tradeoffs", tradeoffs)}${sentence("To confirm", toConfirm)}`.slice(0, 500);
const usd = (cents: number | null) => (cents === null ? null : Math.round(roundEstimate(cents) / 100));

export async function generateAlternatives(
  deps: AlternativesDeps,
  input: { userId: string; tripId: string; proposalId: string; goal: AlternativeGoal },
): Promise<PlanResult> {
  const log = (deps.logger ?? createPlanLogger)("alternative");
  log.log("start");
  if (!(await deps.getRole(input.tripId, input.userId))) {
    log.log("authorize", { outcome: "refused" });
    return refuse("You can’t do that on this trip.");
  }
  const proposal = await deps.getProposal(input.proposalId);
  if (!proposal || proposal.tripId !== input.tripId || proposal.origin !== "member" || proposal.status !== "open" || !proposal.change) {
    log.log("authorize", { outcome: "refused" });
    return refuse("Alternatives can only be found for an open proposal.");
  }
  if (proposal.alternatives) return refuse("Alternatives were already suggested for this proposal.");
  log.log("authorize", { outcome: "ok" });

  const latest = await deps.getLatestItinerary(input.tripId);
  if (!latest || latest.id !== proposal.itineraryId) return refuse("The plan changed since this was proposed.");
  const ai = provider(deps, log);
  if ("error" in ai) return refuse(ai.error);

  const inputs = await deps.store.loadInputs(input.tripId);
  const group = groupOf(inputs);
  log.log("load_inputs", { participants: inputs.participants.length });
  if (!group) return refuse("Alternatives can be found once at least one traveler has checked in.");
  const base = planOf(latest);
  const current = evaluateChange({ base, change: proposal.change, author: "traveler", constraints: group.gc, notCheckedIn: group.notCheckedIn });
  if (!current.ok) return refuse("This proposal no longer matches the plan.");

  const { provider: p, config } = ai;
  log.log("research_mode", { mode: "none" });
  const started = await begin(deps, log, {
    tripId: input.tripId,
    userId: input.userId,
    kind: "alternative",
    inputRevision: snapshotRevision(group.snapshot),
    participantCount: group.gc.participants,
    optionId: null,
    model: config.model,
    reserveMicros: worstCaseMicros(plannedCalls("alternative", THINKING_ALLOWANCE[config.thinkingLevel], false), config.maxAttempts, config.prices),
    limits: config.limits,
  });
  if (!("requestId" in started)) return started;
  const { requestId } = started;

  const brief = toAiBrief(group.gc);
  const privacy = privacyContext(inputs.participants, group.gc.budget, SOFT_BUDGET_STRETCH);

  return runGuarded(deps, log, requestId, async (signal) => {
    const out = await runAlternativesPipeline({
      provider: p,
      record: recorder(deps, log, requestId, config),
      signal,
      prompt: alternativesPrompt({
        goal: input.goal,
        // No budget thresholds (firm or target): fit is checked in code afterwards.
        brief: { travelers: brief.travelers, hardRequirements: withoutBudget(brief.hardRequirements), pace: brief.preferences.pace },
        costContext: {
          currentPerPersonUsd: usd(current.evaluation.before.perPersonCents),
          proposedPerPersonUsd: usd(current.evaluation.after.perPersonCents),
        },
        plan: planForPrompt(base),
        proposal: {
          title: proposal.title,
          reason: proposal.reason,
          operations: proposal.change!.ops.map((op) => describeOp(op, base)),
        },
        checks: current.evaluation.conflicts.filter((c) => c.severity !== "info").map((c) => ({ title: c.title, detail: c.detail })),
      }),
    });

    // Deterministic validation of every suggestion.
    const checked: { title: string; reason: string; change: unknown; evaluation: Evaluation }[] = [];
    // Diagnostics only: fixed codes, never amounts, names or suggestion text.
    const setAsideReasons: string[] = [];
    let costNeutral = 0;
    for (const alt of out.alternatives.slice(0, MAX_ALTERNATIVES)) {
      const change = changeFromAi(alt.operations, base);
      const result = change
        ? evaluateChange({ base, change, author: "ai", constraints: group.gc, notCheckedIn: group.notCheckedIn })
        : null;
      if (!change || !result) {
        setAsideReasons.push("invalid_operations");
        continue;
      }
      if (!result.ok) {
        setAsideReasons.push(result.error);
        continue;
      }
      if (result.evaluation.status === "conflict") {
        const codes = result.evaluation.conflicts.filter((c) => c.severity === "blocking").map((c) => c.code);
        setAsideReasons.push([...new Set(codes)].sort().join("+") || "conflict");
        continue;
      }
      const { before, after } = result.evaluation;
      if (before.perPersonCents !== null && after.perPersonCents !== null && after.perPersonCents <= before.perPersonCents) costNeutral += 1;
      // Model text is redacted of private budget figures before it's stored.
      checked.push(
        redactDeep(
          {
            title: alt.title.slice(0, 120),
            reason: describe(alt.summary, alt.tradeoffs, alt.toConfirm),
            change,
            evaluation: result.evaluation,
          },
          privacy,
        ),
      );
    }
    log.log("validate", { requestId, alternatives: out.alternatives.length, compatible: checked.length, costNeutral, setAsideReasons });
    const setAside = setAsideReasons.length;

    const note = [
      checked.length === 0 && out.noneFoundReason ? redactDeep(out.noneFoundReason, privacy) : "",
      setAside > 0 ? `${setAside} ${setAside === 1 ? "suggestion was" : "suggestions were"} set aside because ${setAside === 1 ? "it" : "they"} still conflicted with someone’s constraints or didn’t match the plan.` : "",
    ]
      .filter(Boolean)
      .join(" ")
      .slice(0, 400);

    const saved = await deps.store.saveAlternatives(requestId, proposal.id, {
      goal: input.goal,
      note,
      alternatives: checked,
    });
    log.log("save", { outcome: "ok", requestId });
    return `${saved} ${goalTitle[input.goal]}`;
  });
}
