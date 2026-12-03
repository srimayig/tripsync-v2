import { CircleAlert, CircleDashed, Lock, Scale, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Pill } from "@/components/ui/primitives";
import { BUDGET_BANDS, MAX_TRAVEL_HOURS, labelOf } from "@/domain/checkin/options";
import type { Finding, GroupSync, Tally } from "@/domain/group-sync/reconcile";
import { cn } from "@/lib/cn";

const KIND = {
  conflict: {
    label: "Conflict",
    icon: CircleAlert,
    className: "border-terracotta/30 bg-terracotta-soft/60",
    iconClass: "text-terracotta-ink",
  },
  tension: { label: "Needs a compromise", icon: Scale, className: "border-sun/40 bg-sun-soft/60", iconClass: "text-ink" },
  missing: {
    label: "Waiting on info",
    icon: CircleDashed,
    className: "border-line bg-white/50",
    iconClass: "text-ink-faint",
  },
} as const;

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function GroupSyncPanel({ sync }: { sync: GroupSync }) {
  const { readiness } = sync;

  if (readiness.submitted === 0) {
    return (
      <div className="rounded-[1.5rem] border border-dashed border-line p-8 text-center">
        <Users aria-hidden="true" className="mx-auto size-8 text-forest" />
        <h3 className="mt-3 font-display text-2xl font-medium">Group Sync starts with the first check-in</h3>
        <p className="mx-auto mt-2 max-w-md text-ink-muted">
          As travelers check in, TripSync finds where your group agrees, where it doesn’t, and what’s still missing.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-12">
      {sync.findings.length > 0 ? <Findings findings={sync.findings} /> : null}

      <dl className="grid gap-x-12 gap-y-8 md:grid-cols-2">
        <Row label="The group agrees on">
          <Tallies
            tallies={[...sync.shared.atmospheres, ...sync.shared.landscapes, ...sync.shared.activities]}
            outOf={readiness.submitted}
            empty={readiness.submitted < 2 ? "Shows up once two people check in." : "No strong overlap yet."}
          />
        </Row>

        <Row label="Dates">
          {sync.dates.window ? (
            <p>
              <span className="font-medium">
                {formatDate(sync.dates.window.start)} – {formatDate(sync.dates.window.end)}
              </span>{" "}
              <span className="text-ink-muted">
                · {sync.dates.window.nights} {sync.dates.window.nights === 1 ? "night" : "nights"} · works for{" "}
                {sync.dates.window.available} of {sync.dates.window.outOf} with dates
              </span>
            </p>
          ) : (
            <p className="text-ink-muted">
              {sync.dates.undecided === readiness.submitted
                ? "No one has shared dates yet."
                : "No shared window yet."}
            </p>
          )}
          {sync.dates.undecided > 0 ? (
            <p className="mt-1 text-sm text-ink-faint">{sync.dates.undecided} still deciding</p>
          ) : null}
        </Row>

        <Row label="Getting there">
          <p>
            {sync.transport.common.length > 0 ? (
              <span className="font-medium">{sync.transport.common.map((t) => t.label).join(" or ")}</span>
            ) : (
              <span className="text-ink-muted">No common option yet</span>
            )}
            {sync.transport.strictestHours ? (
              <span className="text-ink-muted">
                {" "}
                · {labelOf(MAX_TRAVEL_HOURS, sync.transport.strictestHours as 2 | 4 | 6).toLowerCase()} each way
              </span>
            ) : null}
          </p>
          <p className="mt-1 text-sm text-ink-faint">
            {sync.transport.carsAvailable} {sync.transport.carsAvailable === 1 ? "car" : "cars"} available
            {sync.places.departures.length > 0 ? ` · leaving from ${sync.places.departures.join(", ")}` : ""}
          </p>
        </Row>

        <Row label="Where to stay">
          <p>
            {sync.stay.common.length > 0 ? (
              <span className="font-medium">{sync.stay.common.map((t) => t.label).join(" or ")}</span>
            ) : (
              <span className="text-ink-muted">No common option yet</span>
            )}
          </p>
          {sync.stay.ownRoomCount > 0 ? (
            <p className="mt-1 text-sm text-ink-faint">
              {sync.stay.ownRoomCount} {sync.stay.ownRoomCount === 1 ? "person needs" : "people need"} their own room
            </p>
          ) : null}
        </Row>

        <Row label="Pace">
          <Tallies tallies={sync.pace} outOf={readiness.submitted} empty="Not enough answers yet." />
        </Row>

        <Row label="Needs to respect" hint="Always non-negotiable. Never attributed to anyone.">
          <Tallies
            tallies={[...sync.needs.dietary, ...sync.needs.accessibility]}
            outOf={readiness.submitted}
            empty="None shared."
          />
          {sync.needs.additionalNotes > 0 ? (
            <p className="mt-2 text-sm text-ink-faint">
              {sync.needs.additionalNotes} {sync.needs.additionalNotes === 1 ? "traveler added" : "travelers added"}{" "}
              private notes for planning
            </p>
          ) : null}
        </Row>

        <Row label="Group budget" hint="Individual budgets are private.">
          {sync.budget.band ? (
            <p>
              <span className="font-medium">Plan for {BUDGET_BANDS[sync.budget.band]}</span>{" "}
              <span className="text-ink-muted">per person</span>
            </p>
          ) : (
            <p className="inline-flex items-center gap-2 text-ink-muted">
              <Lock aria-hidden="true" className="size-4" />
              Hidden until 3 travelers check in
            </p>
          )}
          {sync.budget.hardCount > 0 ? (
            <p className="mt-1 text-sm text-ink-faint">
              {sync.budget.hardCount} {sync.budget.hardCount === 1 ? "traveler has" : "travelers have"} a hard limit
            </p>
          ) : null}
        </Row>

        {sync.places.wishlist.length > 0 || sync.places.avoid.length > 0 ? (
          <Row label="Places mentioned">
            {sync.places.wishlist.length > 0 ? <p>Wishlist: {sync.places.wishlist.join(", ")}</p> : null}
            {sync.places.avoid.length > 0 ? (
              <p className="mt-1 text-ink-muted">Rather not: {sync.places.avoid.join(", ")}</p>
            ) : null}
          </Row>
        ) : null}
      </dl>
    </div>
  );
}

function Findings({ findings }: { findings: Finding[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {findings.map((f, i) => {
        const kind = KIND[f.kind];
        const Icon = kind.icon;
        return (
          <li key={`${f.topic}-${i}`} className={cn("flex gap-4 rounded-2xl border p-4", kind.className)}>
            <Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0", kind.iconClass)} />
            <div>
              <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">{kind.label}</p>
              <p className="mt-0.5 font-medium text-ink">{f.title}</p>
              <p className="mt-0.5 text-sm text-ink-muted">{f.detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="border-t border-line pt-4">
      <dt className="text-xs font-semibold tracking-[0.14em] text-forest uppercase">{label}</dt>
      {hint ? <p className="mt-0.5 text-xs text-ink-faint">{hint}</p> : null}
      <dd className="mt-2">{children}</dd>
    </div>
  );
}

function Tallies({ tallies, outOf, empty }: { tallies: Tally[]; outOf: number; empty: string }) {
  if (tallies.length === 0) return <p className="text-ink-muted">{empty}</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {tallies.map((t) => (
        <li key={t.id}>
          <Pill tone="forest" className="text-sm">
            {t.label}
            <span className="text-forest/70">
              {t.count}/{outOf}
            </span>
          </Pill>
        </li>
      ))}
    </ul>
  );
}
