import type { AiOperation } from "@/domain/planning/ai-schemas";
import { changeOp, type Change, type ChangeOp, type PlanState } from "./change";

/**
 * Converts the model's flat operations into validated change operations.
 * Anything that doesn't form a valid operation drops the whole alternative:
 * a partly understood suggestion is never shown as if it were complete.
 * Whether the result fits the group is decided afterwards by reconcile.ts.
 */
export function changeFromAi(ops: AiOperation[], base: PlanState): Change | null {
  const out: ChangeOp[] = [];
  for (const o of ops) {
    const existing = o.day !== null && o.position !== null ? base.items.find((i) => i.day === o.day && i.position === o.position) : undefined;
    const item = {
      slot: o.slot ?? existing?.slot,
      kind: o.kind ?? existing?.kind,
      title: o.title ?? undefined,
      details: o.details ?? "",
      durationMinutes: o.durationMinutes,
      transportMode: o.transportMode,
      oneWayHours: o.oneWayHours,
      stayType: o.stayType,
    };
    const replacing = o.replacesCostLabel
      ? base.costs.find((c) => c.category === o.costCategory && c.label.toLowerCase() === o.replacesCostLabel!.toLowerCase())
      : undefined;
    const candidate =
      o.action === "replace_item"
        ? { op: o.action, day: o.day, position: o.position, item }
        : o.action === "add_item"
          ? { op: o.action, day: o.day, item }
          : o.action === "remove_item"
            ? { op: o.action, day: o.day, position: o.position }
            : o.action === "set_cost"
              ? {
                  op: o.action,
                  replaces: o.replacesCostLabel ? { category: o.costCategory, label: replacing?.label ?? o.replacesCostLabel } : null,
                  line: {
                    category: o.costCategory,
                    label: o.costLabel ?? replacing?.label,
                    allocation: o.allocation ?? replacing?.allocation ?? "shared",
                    amountCents: o.amountUsd === null ? null : Math.round(o.amountUsd) * 100,
                  },
                }
              : { op: o.action, target: { category: o.costCategory, label: o.costLabel } };
    const parsed = changeOp.safeParse(candidate);
    if (!parsed.success) return null;
    out.push(parsed.data);
  }
  return out.length > 0 ? { ops: out } : null;
}
