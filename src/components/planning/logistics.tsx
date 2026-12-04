import { BedDouble, Car } from "lucide-react";
import { Pill } from "@/components/ui/primitives";
import { STAY_TYPES, TRANSPORT_MODES } from "@/domain/checkin/options";
import { roundEstimate } from "@/domain/planning/costs";
import { humanizeTimes as t, type StoredLogistics } from "@/domain/planning/logistics";
import { formatUsd } from "@/domain/money";

/**
 * Where the group stays and how it travels, from the itinerary. Every figure
 * is an AI estimate. Alternatives are for comparison and are not part of the
 * plan or its budget.
 */

const STAY_LABEL: Record<string, string> = Object.fromEntries(STAY_TYPES.map((s) => [s.id, s.label]));
const MODE_LABEL: Record<string, string> = Object.fromEntries(TRANSPORT_MODES.map((m) => [m.id, m.label]));

const usd = (dollars: number | null) => (dollars === null ? null : `about ${formatUsd(roundEstimate(dollars * 100))}`);
const hours = (h: number | null) => (h === null ? null : h < 1 ? `about ${Math.round(h * 60)} min` : `about ${Math.round(h * 2) / 2} hrs`);

function ReviewNote() {
  return (
    <p role="note" className="mt-4 rounded-lg border border-amber/40 bg-amber-soft px-4 py-3 text-sm text-ink">
      An approved change touched this part of the plan after it was written. Check it against the itinerary and the
      budget before booking.
    </p>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[7.5rem_1fr] sm:gap-4">
      <dt className="board text-ink-faint">{label}</dt>
      <dd className="text-ink-muted">{children}</dd>
    </div>
  );
}

export function StaySection({ logistics }: { logistics: StoredLogistics }) {
  const { recommended: r, alternatives, why, checkIn, checkOut } = logistics.stay;
  const nightly = usd(r.nightlyUsd);
  const total = usd(r.totalUsd);
  return (
    <section aria-labelledby="stay-heading" className="rounded-card border border-line bg-paper p-6">
      <div className="flex items-start gap-3">
        <BedDouble aria-hidden="true" className="mt-1 size-5 shrink-0 text-brand" />
        <div className="min-w-0">
          <h3 id="stay-heading" className="font-display text-2xl leading-tight font-medium">Where you’ll stay</h3>
          <p className="mt-1 text-lg text-ink">{r.name}</p>
          <p className="mt-1 text-sm text-ink-muted">{why}</p>
        </div>
      </div>
      <dl className="mt-5 flex flex-col gap-3 text-sm">
        <Row label="Type">{STAY_LABEL[r.type] ?? r.type}</Row>
        <Row label="Area">{r.area}</Row>
        <Row label="Sleeping">{r.sleeping}</Row>
        {r.amenities.length > 0 ? <Row label="Look for">{r.amenities.join(", ")}</Row> : null}
        <Row label="Getting around">{r.convenience}</Row>
        <Row label="Check-in">{t(checkIn)}</Row>
        <Row label="Checkout">{t(checkOut)}</Row>
        {nightly || total ? (
          <Row label="Estimate">
            {[nightly ? `${nightly} a night` : null, total ? `${total} total for the group` : null].filter(Boolean).join(", ")}.{" "}
            The budget uses its lodging line.
          </Row>
        ) : null}
      </dl>
      {logistics.review.stay ? <ReviewNote /> : null}
      {alternatives.length > 0 ? (
        <div className="mt-6 border-t border-line pt-5">
          <p className="text-sm font-medium text-ink">
            Other ways to stay <span className="font-normal text-ink-faint">· for comparison, not in the budget</span>
          </p>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2">
            {alternatives.map((a) => (
              <li key={a.name} className="rounded-lg border border-line p-4 text-sm">
                <p className="font-medium text-ink">{a.name}</p>
                <p className="mt-0.5 text-xs text-ink-faint">
                  {STAY_LABEL[a.type] ?? a.type} · {a.area}
                </p>
                {usd(a.totalUsd) ? <p className="mt-2 text-ink">{usd(a.totalUsd)} total for the group</p> : null}
                <p className="mt-1 text-ink-muted">{a.sleeping}</p>
                {a.tradeoff ? <p className="mt-1 text-ink-muted">{a.tradeoff}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-5 text-xs text-ink-faint">Estimates from AI, not live prices or availability. Nothing is reserved.</p>
    </section>
  );
}

export function TransportSection({ logistics }: { logistics: StoredLogistics }) {
  const { there, back, local, parking, alternatives } = logistics.transport;
  const leg = (l: typeof there) => [MODE_LABEL[l.mode] ?? l.mode, l.route, hours(l.durationHours)].filter(Boolean).join(" · ");
  return (
    <section aria-labelledby="transport-heading" className="rounded-card border border-line bg-paper p-6">
      <div className="flex items-start gap-3">
        <Car aria-hidden="true" className="mt-1 size-5 shrink-0 text-brand" />
        <h3 id="transport-heading" className="font-display text-2xl leading-tight font-medium">Getting there and around</h3>
      </div>
      <dl className="mt-5 flex flex-col gap-3 text-sm">
        <Row label="There">
          {leg(there)}
          <span className="block text-ink-faint">Leave {t(there.departureWindow)}</span>
        </Row>
        <Row label="Back">
          {leg(back)}
          <span className="block text-ink-faint">Leave {t(back.departureWindow)}</span>
        </Row>
        {local.length > 0 ? (
          <Row label="Once there">
            <ul className="flex flex-col gap-1">
              {local.map((l) => (
                <li key={l}>{t(l)}</li>
              ))}
            </ul>
          </Row>
        ) : null}
        {parking ? <Row label="Parking">{t(parking)}</Row> : null}
      </dl>
      {logistics.review.transport ? <ReviewNote /> : null}
      {alternatives.length > 0 ? (
        <div className="mt-6 border-t border-line pt-5">
          <p className="text-sm font-medium text-ink">
            Other ways to travel <span className="font-normal text-ink-faint">· for comparison, not in the budget</span>
          </p>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2">
            {alternatives.map((a) => (
              <li key={a.summary} className="rounded-lg border border-line p-4 text-sm">
                <p className="font-medium text-ink">
                  {MODE_LABEL[a.mode] ?? a.mode}
                  {hours(a.durationHours) ? <span className="font-normal text-ink-faint"> · {hours(a.durationHours)} each way</span> : null}
                </p>
                <p className="mt-1 text-ink-muted">{a.summary}</p>
                {usd(a.costPerPersonUsd) ? <p className="mt-2 text-ink">{usd(a.costPerPersonUsd)} per person, round trip</p> : null}
                <p className="mt-1 text-ink-muted">{a.tradeoff}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-5 text-xs text-ink-faint">Typical times and costs from AI. No schedules or fares are checked.</p>
    </section>
  );
}

export function BookAheadPill() {
  return <Pill tone="warning">Usually book ahead</Pill>;
}
