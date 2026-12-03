import { AlertTriangle, CheckCircle2, CircleDashed, CircleHelp, ExternalLink, FileSearch, XCircle } from "lucide-react";
import { Pill } from "@/components/ui/primitives";
import type { Blocker } from "@/domain/planning/constraints";
import {
  BUDGET_FIT_COPY,
  COST_CATEGORY_LABEL,
  EVIDENCE_LABEL,
  roundEstimate,
  shareOf,
  summarizeCosts,
  type BudgetFit,
  type CostLine,
} from "@/domain/planning/costs";
import type { Check, CheckStatus } from "@/domain/planning/validate";
import { formatUsd } from "@/domain/money";
import { cn } from "@/lib/cn";
import type { Source } from "@/server/planning/queries";

/** Rounded "about $X" — estimates are never shown to the cent. */
export function approx(cents: number | null) {
  return cents === null ? "Unknown" : `~${formatUsd(roundEstimate(cents))}`;
}

const FIT_TONE: Record<BudgetFit, "forest" | "sun" | "terracotta" | "neutral"> = {
  fits: "forest",
  stretch: "sun",
  over_preferred: "sun",
  over_hard: "terracotta",
  unknown: "neutral",
};

export function BudgetFitPill({ fit }: { fit: BudgetFit }) {
  return <Pill tone={FIT_TONE[fit]}>{BUDGET_FIT_COPY[fit].label}</Pill>;
}

export function PerPerson({
  cents,
  completeness,
  className,
}: {
  cents: number | null;
  completeness: "complete" | "partial";
  className?: string;
}) {
  return (
    <p className={className}>
      <span className="font-display text-3xl font-medium">{approx(cents)}</span>
      <span className="ml-1.5 text-sm text-ink-muted">per person, estimated</span>
      {completeness === "partial" ? (
        <span className="mt-1 block text-xs text-terracotta-ink">Some costs are still unknown, so this isn’t all-in yet.</span>
      ) : null}
    </p>
  );
}

const CHECK_ICON: Record<CheckStatus, { icon: typeof CheckCircle2; className: string; label: string }> = {
  validated: { icon: CheckCircle2, className: "text-forest", label: "Checked" },
  evidence: { icon: FileSearch, className: "text-ocean", label: "Supported by sources" },
  unresolved: { icon: CircleHelp, className: "text-ink-faint", label: "Not confirmed yet" },
  tension: { icon: AlertTriangle, className: "text-sun", label: "Tradeoff" },
  violated: { icon: XCircle, className: "text-terracotta", label: "Fails" },
};

export function ChecksList({ checks }: { checks: Check[] }) {
  if (checks.length === 0) return null;
  return (
    <ul className="divide-y divide-line">
      {checks.map((c) => {
        const s = CHECK_ICON[c.status];
        const Icon = s.icon;
        return (
          <li key={c.id} className="flex gap-3 py-3 text-sm">
            <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", s.className)} />
            <span>
              <span className="font-medium text-ink">{c.label}</span>
              <span className="sr-only"> ({s.label})</span>
              <span className="block text-ink-muted">{c.detail}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function Refs({ refs, sources }: { refs: number[]; sources: Source[] }) {
  const linked = refs.map((r) => sources.find((s) => s.ref === r)).filter((s): s is Source => Boolean(s));
  if (linked.length === 0) return null;
  return (
    <span className="ml-1 inline-flex gap-0.5 align-super text-[10px]">
      {linked.map((s) => (
        <a
          key={s.ref}
          href={s.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          title={s.title}
          className="rounded px-0.5 text-ocean hover:underline"
        >
          [{s.ref}]
        </a>
      ))}
    </span>
  );
}

export function CostTable({ lines, participants, sources }: { lines: CostLine[]; participants: number; sources: Source[] }) {
  const summary = summarizeCosts(lines, participants);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Estimated costs</caption>
        <thead className="text-xs tracking-wide text-ink-faint uppercase">
          <tr>
            <th scope="col" className="py-2 pr-4 font-medium">Item</th>
            <th scope="col" className="py-2 pr-4 font-medium">How it’s split</th>
            <th scope="col" className="py-2 pr-4 font-medium">Evidence</th>
            <th scope="col" className="py-2 text-right font-medium">Per person</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {lines.map((l, i) => {
            const share =
              l.amountCents === null ? null : l.allocation === "shared" ? shareOf(l.amountCents, participants) : l.amountCents;
            return (
              <tr key={i}>
                <td className="py-2.5 pr-4">
                  <span className="text-ink">{l.label}</span>
                  <Refs refs={l.sourceRefs} sources={sources} />
                  <span className="block text-xs text-ink-faint">{COST_CATEGORY_LABEL[l.category]}</span>
                </td>
                <td className="py-2.5 pr-4 text-ink-muted">
                  {l.allocation === "shared" ? `Shared: ${approx(l.amountCents)} ÷ ${participants}` : "Each person"}
                </td>
                <td className="py-2.5 pr-4">
                  <span className={cn("text-xs", l.evidence === "unknown" ? "text-terracotta-ink" : "text-ink-muted")}>
                    {EVIDENCE_LABEL[l.evidence]}
                  </span>
                </td>
                <td className="py-2.5 text-right tabular-nums">{approx(share)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-ink/20 font-medium">
            <td colSpan={3} className="py-3">
              Total per person{summary.completeness === "partial" ? " (incomplete)" : ""}
            </td>
            <td className="py-3 text-right tabular-nums">{approx(summary.perPersonCents)}</td>
          </tr>
        </tfoot>
      </table>
      {summary.missingCategories.length > 0 ? (
        <p className="mt-2 text-xs text-terracotta-ink">
          No estimate yet for: {summary.missingCategories.map((c) => COST_CATEGORY_LABEL[c].toLowerCase()).join(", ")}.
        </p>
      ) : null}
      <p className="mt-2 text-xs text-ink-faint">
        Estimates from public information, rounded. Not live prices or availability. Totals are calculated by TripSync,
        not the AI.
      </p>
    </div>
  );
}

export function SourcesList({ sources, queries = [] }: { sources: Source[]; queries?: string[] }) {
  if (sources.length === 0) {
    return <p className="text-sm text-ink-muted">No sources were retrieved, so every figure here is an unsupported estimate.</p>;
  }
  return (
    <div>
      <ol className="flex flex-col gap-1.5 text-sm">
        {sources.map((s) => (
          <li key={s.ref} className="flex gap-2">
            <span className="w-7 shrink-0 text-ink-faint tabular-nums">[{s.ref}]</span>
            <a
              href={s.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex min-w-0 items-center gap-1 text-ocean hover:underline"
            >
              <span className="truncate">{s.title}</span>
              <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
            </a>
            <span className="shrink-0 text-xs text-ink-faint">{s.kind === "maps" ? "Google Maps" : "Web"}</span>
          </li>
        ))}
      </ol>
      {queries.length > 0 ? (
        <p className="mt-3 text-xs text-ink-faint">
          Searched for:{" "}
          {queries.map((q, i) => (
            <span key={q}>
              {i > 0 ? ", " : ""}
              <a
                href={`https://www.google.com/search?q=${encodeURIComponent(q)}`}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="hover:underline"
              >
                {q}
              </a>
            </span>
          ))}
        </p>
      ) : null}
      <p className="mt-3 text-xs text-ink-faint">
        Sources come from Google Search and Maps grounding. Links are provided by Google and may expire.
      </p>
    </div>
  );
}

export function BlockersList({ blockers }: { blockers: Pick<Blocker, "title" | "detail" | "resolutions">[] }) {
  return (
    <ul className="flex flex-col gap-4">
      {blockers.map((b, i) => (
        <li key={i} className="rounded-2xl border border-terracotta/30 bg-terracotta-soft/40 p-5">
          <p className="flex items-center gap-2 font-medium text-ink">
            <XCircle aria-hidden="true" className="size-4 text-terracotta" /> {b.title}
          </p>
          <p className="mt-1 text-sm text-ink-muted">{b.detail}</p>
          {b.resolutions.length > 0 ? (
            <>
              <p className="mt-3 text-xs font-medium tracking-wide text-ink-faint uppercase">Ways to resolve it</p>
              <ul className="mt-1 list-disc pl-5 text-sm text-ink-muted">
                {b.resolutions.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function StaleNotice({ reasons, what }: { reasons: string[]; what: string }) {
  if (reasons.length === 0) return null;
  return (
    <div role="status" className="flex gap-3 rounded-2xl border border-sun/40 bg-sun-soft/60 p-4 text-sm">
      <CircleDashed aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink" />
      <div>
        <p className="font-medium text-ink">These {what} may be out of date</p>
        <ul className="mt-1 text-ink-muted">
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
