import { AlertTriangle, CheckCircle2, CircleDashed, CircleDot, CircleHelp, ExternalLink, FileSearch, Lock, Sparkles, XCircle } from "lucide-react";
import { Pill } from "@/components/ui/primitives";
import type { Blocker } from "@/domain/planning/constraints";
import {
  BUDGET_FIT_COPY,
  COST_CATEGORY_LABEL,
  EVIDENCE_LABEL,
  costTable,
  roundEstimate,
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

const FIT_TONE: Record<BudgetFit, "success" | "warning" | "danger" | "neutral"> = {
  fits: "success",
  stretch: "warning",
  over_preferred: "warning",
  over_hard: "danger",
  unknown: "neutral",
};

export function BudgetFitPill({ fit }: { fit: BudgetFit }) {
  return (
    <span title={BUDGET_FIT_COPY[fit].detail}>
      <Pill tone={FIT_TONE[fit]}>{BUDGET_FIT_COPY[fit].label}</Pill>
    </span>
  );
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
        <span className="mt-1 block text-xs text-coral-ink">Some costs are still unknown, so this isn’t all-in yet.</span>
      ) : null}
    </p>
  );
}

const CHECK_ICON: Record<CheckStatus, { icon: typeof CheckCircle2; className: string; label: string }> = {
  validated: { icon: CheckCircle2, className: "text-brand", label: "Checked" },
  evidence: { icon: FileSearch, className: "text-sky-ink", label: "A source mentions this, not verified" },
  planned: { icon: CircleDot, className: "text-sky-ink", label: "Planned, not verified" },
  unresolved: { icon: CircleHelp, className: "text-ink-faint", label: "Not confirmed yet" },
  tension: { icon: AlertTriangle, className: "text-amber", label: "Tradeoff" },
  violated: { icon: XCircle, className: "text-coral", label: "Fails" },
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
          className="rounded px-0.5 text-sky-ink hover:underline"
        >
          [{s.ref}]
        </a>
      ))}
    </span>
  );
}

const dollars = (n: number) => formatUsd(n * 100);

export function CostTable({ lines, participants, sources }: { lines: CostLine[]; participants: number; sources: Source[] }) {
  const table = costTable(lines, participants);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Estimated costs</caption>
        <thead className="board text-ink-faint">
          <tr>
            <th scope="col" className="py-2 pr-4 font-medium">Item</th>
            <th scope="col" className="py-2 pr-4 font-medium">How it’s split</th>
            <th scope="col" className="py-2 pr-4 font-medium">Evidence</th>
            <th scope="col" className="py-2 text-right font-medium">Per person</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {table.rows.map(({ line: l, perPersonDollars, sharedTotalDollars, free, duplicate }, i) => (
            <tr key={i} className={duplicate ? "text-ink-faint line-through" : undefined}>
              <td className="py-2.5 pr-4">
                <span className="text-ink">{l.label}</span>
                <Refs refs={l.sourceRefs} sources={sources} />
                <span className="block text-xs text-ink-faint">
                  {COST_CATEGORY_LABEL[l.category]}
                  {l.note ? ` · ${l.note}` : ""}
                  {duplicate ? " · repeated line, not counted" : ""}
                </span>
              </td>
              <td className="py-2.5 pr-4 text-ink-muted">
                {l.allocation === "shared"
                  ? sharedTotalDollars === null
                    ? "Shared by the group"
                    : `${dollars(sharedTotalDollars)} total ÷ ${participants} = ${dollars(perPersonDollars ?? 0)} each`
                  : "Each person"}
              </td>
              <td className="py-2.5 pr-4">
                <span className={cn("text-xs", l.evidence === "unknown" ? "text-coral-ink" : "text-ink-muted")}>
                  {EVIDENCE_LABEL[l.evidence]}
                </span>
              </td>
              <td className="py-2.5 text-right tabular-nums">
                {perPersonDollars === null ? (
                  <span className="text-coral-ink">Unknown</span>
                ) : free ? (
                  "Free"
                ) : (
                  dollars(perPersonDollars)
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-ink/20 font-medium">
            <td colSpan={3} className="py-3">
              Estimated total per person{table.completeness === "partial" ? " (known costs only)" : ""}
            </td>
            <td className="py-3 text-right tabular-nums">{dollars(table.perPersonDollars)}</td>
          </tr>
        </tfoot>
      </table>
      {table.missingCategories.length > 0 ? (
        <p className="mt-2 text-xs text-coral-ink">
          No estimate yet for: {table.missingCategories.map((c) => COST_CATEGORY_LABEL[c].toLowerCase()).join(", ")}.
        </p>
      ) : null}
      {!table.feesPriced ? (
        <p className="mt-2 text-xs text-ink-muted">
          Taxes and booking fees aren’t itemized here and may add to the total.
        </p>
      ) : null}
      <p className="mt-2 text-xs text-ink-faint">
        Indicative estimates, not quotes: in whole dollars (shares rounded up), so rows add up to the total. Not live
        prices or availability. Totals are calculated by TripSync, not the AI.
      </p>
    </div>
  );
}

/**
 * Sources from Google grounding. Google's Search Suggestions (when present)
 * are shown exactly as provided, in a sandboxed frame so their markup can't
 * touch the page; links in it open in a new tab. "Google Maps" attribution
 * is shown unmodified and marked not to be translated.
 */
export function SourcesList({
  sources,
  queries = [],
  searchEntryPoint = null,
}: {
  sources: Source[];
  queries?: string[];
  searchEntryPoint?: string | null;
}) {
  if (sources.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        None. Nothing in this plan was looked up: it’s AI-generated from the group’s check-ins, so places, travel times
        and costs are indicative and need checking before booking.
      </p>
    );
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
              className="inline-flex min-w-0 items-center gap-1 text-sky-ink hover:underline"
            >
              <span className="truncate">{s.title}</span>
              <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
            </a>
            {s.kind === "maps" ? (
              <span translate="no" className="notranslate shrink-0 text-xs text-ink-faint">
                Google Maps
              </span>
            ) : (
              <span className="shrink-0 text-xs text-ink-faint">Web</span>
            )}
          </li>
        ))}
      </ol>
      {searchEntryPoint ? (
        <iframe
          title="Google Search Suggestions"
          srcDoc={searchEntryPoint}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          className="mt-3 h-24 w-full border-0"
        />
      ) : queries.length > 0 ? (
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
        Sources come from Google Search and <span translate="no" className="notranslate">Google Maps</span> grounding.
        A source is cited only where its content mentions the claim; that’s not a verification. Links are provided by
        Google and may expire.
      </p>
    </div>
  );
}

export function BlockersList({ blockers }: { blockers: Pick<Blocker, "title" | "detail" | "resolutions">[] }) {
  return (
    <ul className="flex flex-col gap-4">
      {blockers.map((b, i) => (
        <li key={i} className="rounded-lg border border-coral/30 bg-coral-soft/40 p-5">
          <p className="flex items-center gap-2 font-medium text-ink">
            <XCircle aria-hidden="true" className="size-4 text-coral" /> {b.title}
          </p>
          <p className="mt-1 text-sm text-ink-muted">{b.detail}</p>
          {b.resolutions.length > 0 ? (
            <>
              <p className="board mt-3 font-medium text-ink-faint">Ways to resolve it</p>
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
    <div role="status" className="flex gap-3 rounded-lg border border-amber/40 bg-amber-soft/60 p-4 text-sm">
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

/**
 * Labels a plan made without external research: AI suggestions, as opposed
 * to researched or verified information. TripSync's own checks and budget
 * math are separate and deterministic.
 */
export function AiSuggestionsNotice({ what }: { what: string }) {
  return (
    <div role="note" className="flex gap-3 rounded-lg border border-line bg-paper p-4 text-sm">
      <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-sky-ink" />
      <div>
        <p className="font-medium text-ink">AI-generated suggestions, not researched</p>
        <p className="mt-1 text-ink-muted">
          These {what} come from AI using the group’s check-ins. Nothing was looked up, so places, opening times,
          travel times, prices and accessibility are unverified, and costs are indicative estimates. TripSync’s
          constraint checks and budget math are calculated separately; confirm details before booking.
        </p>
      </div>
    </div>
  );
}

/**
 * Shown when the latest plan was made with Google Search/Maps grounding,
 * whose terms don't allow showing it to the whole group.
 */
/**
 * Shown on legacy trips whose stored output used Google grounding and so is
 * withheld from the group (see research-mode.ts). Only the wording is simple;
 * the output stays hidden until a new, shareable version is generated.
 */
export function WithheldNotice({ what, canRegenerate }: { what: "itinerary" | "getaways"; canRegenerate: boolean }) {
  return (
    <div role="status" className="flex gap-3 rounded-lg border border-line bg-mist/60 p-4 text-sm">
      <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-muted" />
      <div>
        <p className="font-medium text-ink">
          {what === "itinerary" ? "Your itinerary needs an update." : "Your getaway options need an update."}
        </p>
        <p className="mt-1 text-ink-muted">
          {canRegenerate ? "Generate a new plan to share with your group." : "The organizer can generate a new plan to share with the group."}{" "}
          Everyone’s check-ins and decisions are still saved.
        </p>
      </div>
    </div>
  );
}
