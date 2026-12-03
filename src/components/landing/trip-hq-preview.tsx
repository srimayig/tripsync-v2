import { Container, Eyebrow, Pill } from "@/components/ui/primitives";

const CHECKS = [
  { label: "Dates", detail: "Still works for all 5 travelers", ok: true },
  { label: "Budget", detail: "Exceeds 1 traveler’s private limit", ok: false },
  { label: "Must-haves", detail: "Accessible ground-floor room kept", ok: true },
] as const;

export function TripHqPreview() {
  return (
    <section id="trip-hq" className="scroll-mt-20 bg-forest-deep text-ivory">
      <Container className="grid items-center gap-14 py-20 md:py-28 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
        <div>
          <Eyebrow className="text-sun">Trip HQ</Eyebrow>
          <h2 className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance sm:text-5xl">
            Every change, checked against everyone.
          </h2>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-ivory/75">
            Propose an upgrade and TripSync works out the cost per person, checks it against each
            traveler&rsquo;s private limit and hard constraints, and suggests a compromise when
            something breaks. Only approved, validated changes update the shared plan.
          </p>
          <ul className="mt-8 grid gap-3 text-ivory/85 sm:grid-cols-2">
            {[
              "Day-by-day itinerary",
              "Transparent all-in budget",
              "Proposals and approvals",
              "Bookings and to-dos",
            ].map((item) => (
              <li key={item} className="flex items-center gap-3">
                <span className="size-1.5 rounded-full bg-sun" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <figure>
          <div className="rounded-[1.75rem] bg-ivory p-6 text-ink shadow-lift sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Pill tone="sun">Proposal</Pill>
              <span className="text-sm text-ink-muted">Awaiting 3 of 5 responses</span>
            </div>
            <h3 className="mt-4 font-display text-2xl font-medium">
              Upgrade to the lakeside cabin
            </h3>
            <p className="mt-1 text-ink-muted">
              <span className="font-semibold text-terracotta-ink">+$46 per person</span> ·
              estimated
            </p>

            <ul className="mt-6 divide-y divide-line border-y border-line">
              {CHECKS.map((check) => (
                <li key={check.label} className="flex items-start gap-3 py-3">
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                      check.ok ? "bg-forest-soft text-forest" : "bg-terracotta-soft text-terracotta-ink"
                    }`}
                  >
                    {check.ok ? "✓" : "!"}
                  </span>
                  <p className="text-sm">
                    <span className="font-semibold">{check.label}</span>
                    <span className="sr-only">{check.ok ? " passes:" : " conflict:"}</span>{" "}
                    <span className="text-ink-muted">{check.detail}</span>
                  </p>
                </li>
              ))}
            </ul>

            <div className="mt-6 rounded-2xl bg-forest-soft p-4">
              <p className="text-xs font-semibold tracking-wide text-forest uppercase">
                Suggested compromise
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-ink">
                Keep the cabin, swap Saturday&rsquo;s restaurant dinner for a group cookout. Net{" "}
                <span className="font-semibold">+$9 per person</span> — within everyone&rsquo;s
                limit.
              </p>
            </div>
          </div>
          <figcaption className="mt-4 text-center text-sm text-ivory/60">
            Illustrative preview of Trip HQ. Figures are examples, not real prices.
          </figcaption>
        </figure>
      </Container>
    </section>
  );
}
