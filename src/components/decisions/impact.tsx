import { AlertTriangle, Info, XCircle } from "lucide-react";
import { approx, BudgetFitPill } from "@/components/planning/parts";
import { COST_CATEGORY_LABEL, roundEstimate } from "@/domain/planning/costs";
import { formatUsd } from "@/domain/money";
import type { Conflict, Evaluation } from "@/domain/proposals/reconcile";
import { cn } from "@/lib/cn";

/**
 * A proposal's impact on the group, as computed by TripSync's deterministic
 * checks: plan cost before and after, by category, and what needs attention.
 * Everything here is group-safe by construction (see reconcile.ts).
 */

function delta(before: number, after: number) {
  const d = roundEstimate(Math.abs(after - before));
  if (d === 0) return "no change";
  return `${after > before ? "+" : "−"}${formatUsd(d)}`;
}

const SEVERITY = {
  blocking: { icon: XCircle, label: "Blocks this change", className: "text-terracotta-ink" },
  warning: { icon: AlertTriangle, label: "Needs attention", className: "text-ink" },
  info: { icon: Info, label: "Note", className: "text-ocean" },
} as const;

export function ConflictList({ conflicts }: { conflicts: Conflict[] }) {
  if (conflicts.length === 0) {
    return <p className="text-sm text-forest-deep">No conflicts with anyone’s constraints were found (based on estimates).</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {conflicts.map((c) => {
        const s = SEVERITY[c.severity];
        const Icon = s.icon;
        return (
          <li key={`${c.code}:${c.title}`} className="flex gap-3 text-sm">
            <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", s.className)} />
            <div>
              <p className="font-medium text-ink">
                <span className="sr-only">{s.label}: </span>
                {c.title}
              </p>
              <p className="text-ink-muted">{c.detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export const STATUS_COPY: Record<Evaluation["status"], { label: string; tone: "forest" | "sun" | "terracotta" }> = {
  compatible: { label: "Works with everyone’s constraints", tone: "forest" },
  needs_attention: { label: "Works, with things to check", tone: "sun" },
  conflict: { label: "Conflicts with a firm constraint", tone: "terracotta" },
};

export function Impact({ evaluation: e }: { evaluation: Evaluation }) {
  const changed = e.categories.filter((c) => c.beforeCents !== c.afterCents || c.beforeUnknown !== c.afterUnknown);
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-ink-muted">Per person now</dt>
          <dd className="mt-1 font-display text-2xl">{approx(e.before.perPersonCents)}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Per person with this change</dt>
          <dd className="mt-1 font-display text-2xl">
            {approx(e.after.perPersonCents)}
            <span className="ml-2 align-middle text-sm text-ink-muted">({delta(e.before.perPersonCents, e.after.perPersonCents)})</span>
          </dd>
        </div>
        <div>
          <dt className="text-ink-muted">Group total</dt>
          <dd className="mt-1">
            {approx(e.before.groupTotalCents)} → {approx(e.after.groupTotalCents)}
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        <BudgetFitPill fit={e.after.fit} />
        {e.after.completeness === "partial" ? (
          <span className="text-xs text-terracotta-ink">Some costs unknown: not all-in yet.</span>
        ) : null}
      </div>
      {changed.length > 0 ? (
        <table className="w-full text-sm">
          <caption className="sr-only">Estimated cost per person by category, before and after</caption>
          <thead>
            <tr className="text-left text-xs text-ink-faint">
              <th scope="col" className="py-1 font-medium">Category</th>
              <th scope="col" className="py-1 text-right font-medium">Now</th>
              <th scope="col" className="py-1 text-right font-medium">After</th>
            </tr>
          </thead>
          <tbody>
            {changed.map((c) => (
              <tr key={c.category} className="border-t border-line">
                <th scope="row" className="py-1.5 text-left font-normal">{COST_CATEGORY_LABEL[c.category]}</th>
                <td className="py-1.5 text-right">{c.beforeUnknown && c.beforeCents === 0 ? "Unknown" : approx(c.beforeCents)}</td>
                <td className="py-1.5 text-right">{c.afterUnknown && c.afterCents === 0 ? "Unknown" : approx(c.afterCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <ConflictList conflicts={e.conflicts} />
      <p className="text-xs text-ink-faint">
        Indicative estimates per person ({e.participants} checked-in {e.participants === 1 ? "traveler" : "travelers"}), checked
        privately against every traveler’s budget. Nothing is booked or verified.
      </p>
    </div>
  );
}
