import { z } from "zod";
import { STAY_TYPES, TRANSPORT_MODES, ids } from "@/domain/checkin/options";
import { ITINERARY_KINDS, ITINERARY_SLOTS } from "@/domain/planning/ai-schemas";
import { COST_CATEGORIES, type CostLine } from "@/domain/planning/costs";

/**
 * Structured changes to the shared itinerary. A proposal is a short list of
 * operations against one itinerary version; applying it is pure and
 * deterministic, so the same proposal always yields the same plan, and the
 * server (never the client or the AI) computes what gets stored.
 *
 * Supported operations, deliberately few:
 *   replace_item – swap an activity, meal, stay or travel leg
 *   add_item     – add something to a day
 *   remove_item  – drop something
 *   set_cost     – change or add a cost estimate
 *   remove_cost  – drop a cost line
 * Items may carry attributes that constraints depend on (transport mode and
 * one-way hours for travel, stay type for lodging), used only to evaluate.
 */

const text = (max: number) => z.string().trim().min(1).max(max);

export const itemInput = z.object({
  slot: z.enum(ITINERARY_SLOTS),
  kind: z.enum(ITINERARY_KINDS),
  title: text(120),
  details: z.string().trim().max(400),
  durationMinutes: z.number().int().min(0).max(720).nullable(),
  transportMode: z.enum(ids(TRANSPORT_MODES)).nullable().optional(),
  oneWayHours: z.number().min(0).max(24).nullable().optional(),
  stayType: z.enum(ids(STAY_TYPES)).nullable().optional(),
});
export type ItemInput = z.infer<typeof itemInput>;

const costRef = z.object({ category: z.enum(COST_CATEGORIES), label: text(120) });
export const costInput = z.object({
  category: z.enum(COST_CATEGORIES),
  label: text(120),
  allocation: z.enum(["per_person", "shared"]),
  /** Null when nobody can estimate it: treated as unknown, never as $0. */
  amountCents: z.number().int().min(0).max(100_000_000).nullable(),
});
export type CostInput = z.infer<typeof costInput>;

const day = z.number().int().min(1).max(15);
const position = z.number().int().min(1).max(20);

export const changeOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("replace_item"), day, position, item: itemInput }),
  z.object({ op: z.literal("add_item"), day, item: itemInput }),
  z.object({ op: z.literal("remove_item"), day, position }),
  z.object({ op: z.literal("set_cost"), replaces: costRef.nullable(), line: costInput }),
  z.object({ op: z.literal("remove_cost"), target: costRef }),
]);
export type ChangeOp = z.infer<typeof changeOp>;

export const changeSchema = z.object({ ops: z.array(changeOp).min(1).max(8) });
export type Change = z.infer<typeof changeSchema>;

export const PROPOSAL_KINDS = ["replace_item", "add_item", "remove_item", "adjust_cost", "alternative"] as const;
export type ProposalKind = (typeof PROPOSAL_KINDS)[number];

export type PlanItem = {
  day: number;
  date: string | null;
  position: number;
  slot: (typeof ITINERARY_SLOTS)[number];
  kind: (typeof ITINERARY_KINDS)[number];
  title: string;
  details: string;
  durationMinutes: number | null;
  optional: boolean;
};

export type PlanState = {
  days: { day: number; date: string | null }[];
  items: PlanItem[];
  costs: CostLine[];
};

export type ChangeError = "unknown_day" | "unknown_item" | "unknown_cost" | "too_many_items" | "too_many_costs" | "duplicate_cost";

export const CHANGE_ERROR_COPY: Record<ChangeError, string> = {
  unknown_day: "That day isn’t part of this trip.",
  unknown_item: "That item isn’t in the current plan anymore.",
  unknown_cost: "That cost line isn’t in the current plan anymore.",
  too_many_items: "A day can hold at most 20 items.",
  too_many_costs: "A plan can hold at most 40 cost lines.",
  duplicate_cost: "There’s already a cost line with that name. Change that one instead.",
};

/** Who wrote a cost figure, recorded on the line. */
export const COST_NOTE = {
  traveler: "Traveler’s estimate, via an approved change.",
  ai: "AI-suggested estimate, via an approved change.",
} as const;

const SLOT_RANK: Record<PlanItem["slot"], number> = { travel: 0, morning: 1, afternoon: 2, evening: 3, overnight: 4 };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const sameLine = (l: { category: string; label: string }, r: { category: string; label: string }) =>
  l.category === r.category && norm(l.label) === norm(r.label);

/** Where a new item goes in its day: by time of day, before the trip home. */
function insertIndex(dayItems: PlanItem[], item: ItemInput): number {
  const rank = SLOT_RANK[item.slot];
  const later = dayItems.findIndex((i) => i.slot !== "travel" && SLOT_RANK[i.slot] > rank);
  if (later >= 0) return later;
  const last = dayItems.at(-1);
  if (item.kind !== "travel" && dayItems.length > 1 && last?.kind === "travel") return dayItems.length - 1;
  return dayItems.length;
}

const toItem = (dayNum: number, date: string | null, item: ItemInput, optional = false): PlanItem => ({
  day: dayNum,
  date,
  position: 0,
  slot: item.slot,
  kind: item.kind,
  title: item.title,
  details: item.details,
  durationMinutes: item.durationMinutes,
  optional,
});

/** Applies a change to a plan. Pure: returns a new plan or the first error. */
export function applyChange(
  base: PlanState,
  change: Change,
  author: keyof typeof COST_NOTE,
): { ok: true; plan: PlanState } | { ok: false; error: ChangeError } {
  const byDay = new Map(base.days.map((d) => [d.day, base.items.filter((i) => i.day === d.day).map((i) => ({ ...i }))]));
  let costs = base.costs.map((c) => ({ ...c }));

  // Item positions refer to the base version, so resolve them before any
  // operation shifts positions.
  for (const op of change.ops) {
    if (op.op === "replace_item" || op.op === "remove_item" || op.op === "add_item") {
      if (!byDay.has(op.day)) return { ok: false, error: "unknown_day" };
    }
    if ((op.op === "replace_item" || op.op === "remove_item") && !byDay.get(op.day)!.some((i) => i.position === op.position)) {
      return { ok: false, error: "unknown_item" };
    }
  }

  const removed = new Set<string>();
  for (const op of change.ops) {
    switch (op.op) {
      case "replace_item": {
        const list = byDay.get(op.day)!;
        const i = list.findIndex((x) => x.position === op.position);
        if (i < 0 || removed.has(`${op.day}:${op.position}`)) return { ok: false, error: "unknown_item" };
        list[i] = { ...toItem(op.day, list[i].date, op.item, list[i].optional), position: list[i].position };
        break;
      }
      case "remove_item": {
        const list = byDay.get(op.day)!;
        const i = list.findIndex((x) => x.position === op.position);
        if (i < 0 || removed.has(`${op.day}:${op.position}`)) return { ok: false, error: "unknown_item" };
        removed.add(`${op.day}:${op.position}`);
        list.splice(i, 1);
        break;
      }
      case "add_item": {
        const list = byDay.get(op.day)!;
        const date = base.days.find((d) => d.day === op.day)?.date ?? null;
        list.splice(insertIndex(list, op.item), 0, { ...toItem(op.day, date, op.item), position: -1 });
        break;
      }
      case "set_cost": {
        const line: CostLine = {
          category: op.line.category,
          label: op.line.label,
          allocation: op.line.allocation,
          amountCents: op.line.amountCents,
          evidence: op.line.amountCents === null ? "unknown" : "estimated",
          sourceRefs: [],
          note: COST_NOTE[author],
        };
        if (op.replaces) {
          const i = costs.findIndex((c) => sameLine(c, op.replaces!));
          if (i < 0) return { ok: false, error: "unknown_cost" };
          if (costs.some((c, j) => j !== i && sameLine(c, line))) return { ok: false, error: "duplicate_cost" };
          costs[i] = line;
        } else {
          if (costs.some((c) => sameLine(c, line))) return { ok: false, error: "duplicate_cost" };
          costs.push(line);
        }
        break;
      }
      case "remove_cost": {
        const before = costs.length;
        costs = costs.filter((c) => !sameLine(c, op.target));
        if (costs.length === before) return { ok: false, error: "unknown_cost" };
        break;
      }
    }
  }

  const items: PlanItem[] = [];
  for (const d of base.days) {
    const list = byDay.get(d.day)!;
    if (list.length > 20) return { ok: false, error: "too_many_items" };
    list.forEach((item, i) => items.push({ ...item, position: i + 1 }));
  }
  if (costs.length > 40) return { ok: false, error: "too_many_costs" };
  return { ok: true, plan: { days: base.days, items, costs } };
}

/** The items a change adds or replaces, with the attributes constraints need. */
export function changedItems(change: Change): { day: number; item: ItemInput }[] {
  return change.ops.flatMap((op) => (op.op === "replace_item" || op.op === "add_item" ? [{ day: op.day, item: op.item }] : []));
}

/** Days whose items a change touches. */
export function touchedDays(change: Change): number[] {
  return [...new Set(change.ops.flatMap((op) => ("day" in op ? [op.day] : [])))].sort((a, b) => a - b);
}

/** A one-line, group-safe description of an operation (no private data exists in ops). */
export function describeOp(op: ChangeOp, base: PlanState): string {
  const at = (d: number, p: number) => base.items.find((i) => i.day === d && i.position === p)?.title ?? "an item";
  const dollars = (c: number | null) => (c === null ? "unknown" : `$${Math.round(c / 100).toLocaleString("en-US")}`);
  switch (op.op) {
    case "replace_item":
      return `Day ${op.day}: replace “${at(op.day, op.position)}” with “${op.item.title}”`;
    case "add_item":
      return `Day ${op.day}: add “${op.item.title}” (${op.item.slot})`;
    case "remove_item":
      return `Day ${op.day}: remove “${at(op.day, op.position)}”`;
    case "set_cost":
      return op.replaces
        ? `Change the “${op.replaces.label}” estimate to ${dollars(op.line.amountCents)}${op.line.allocation === "shared" ? " for the group" : " each"}`
        : `Add a “${op.line.label}” estimate: ${dollars(op.line.amountCents)}${op.line.allocation === "shared" ? " for the group" : " each"}`;
    case "remove_cost":
      return `Remove the “${op.target.label}” cost line`;
  }
}
