import { Check, Circle, TriangleAlert } from "lucide-react";
import { Container } from "@/components/ui/primitives";

const TABS = ["Overview", "Getaways", "Itinerary", "Budget", "Decisions", "Tasks"];

const SYNC = [
  { label: "Dates", detail: "Fri–Sun works for all 5", state: "ok" },
  { label: "Vibe", detail: "Outdoors and food are shared favorites", state: "ok" },
  { label: "Budget", detail: "Fits every budget (estimated)", state: "ok" },
  { label: "Lodging", detail: "Split on cabin vs. camping", state: "warn" },
] as const;

/** A faithful, illustrative mock of Trip HQ's Overview. Figures are examples. */
export function TripHqPreview() {
  return (
    <section id="trip-hq" className="scroll-mt-20 bg-midnight text-white">
      <Container className="grid grid-cols-1 items-center gap-14 py-20 md:py-28 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16 [&>*]:min-w-0">
        <div>
          <p className="board text-sky">Trip HQ</p>
          <h2 className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance sm:text-5xl">
            One place your whole group <em className="font-normal text-peach italic">actually checks.</em>
          </h2>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/75">
            Trip HQ shows who&rsquo;s checked in, where the group agrees, what needs a decision and what to book next.
            Every change is checked against everyone before it touches the shared plan.
          </p>
          <dl className="mt-10 grid max-w-lg grid-cols-2 gap-x-8 gap-y-6">
            {[
              ["Group Sync", "Agreement and conflicts at a glance"],
              ["Getaways", "Options that fit, with tradeoffs"],
              ["Decisions", "Votes, proposals and approvals"],
              ["Bookings & Tasks", "Who books what, clearly labeled"],
            ].map(([t, d]) => (
              <div key={t} className="border-t border-white/15 pt-3">
                <dt className="font-medium">{t}</dt>
                <dd className="mt-1 text-sm text-white/60">{d}</dd>
              </div>
            ))}
          </dl>
        </div>

        <figure>
          <div className="overflow-hidden rounded-card bg-canvas text-ink shadow-lift">
            <div className="flex items-center gap-1.5 border-b border-line bg-paper px-4 py-3" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-coral/70" />
              <span className="size-2.5 rounded-full bg-amber/70" />
              <span className="size-2.5 rounded-full bg-success/60" />
            </div>
            <div className="p-5 sm:p-7">
              <p className="board text-ink-faint">Destination · Yosemite</p>
              <p className="mt-1 font-display text-3xl font-medium">Fall Break Escape</p>
              <ul className="mt-4 flex gap-4 overflow-hidden border-b border-line text-sm" aria-hidden="true">
                {TABS.map((t, i) => (
                  <li key={t} className={`pb-2 ${i === 0 ? "border-b-2 border-brand font-medium" : "text-ink-faint"}`}>
                    {t}
                  </li>
                ))}
              </ul>
              <div className="mt-5 grid gap-4 sm:grid-cols-[1.2fr_1fr]">
                <div className="rounded-lg border border-line bg-paper p-4">
                  <p className="board text-brand">Group sync · 5 of 5 in</p>
                  <ul className="mt-3 space-y-2.5 text-sm">
                    {SYNC.map((s) => (
                      <li key={s.label} className="flex gap-2.5">
                        {s.state === "ok" ? (
                          <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
                        ) : (
                          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-ink" />
                        )}
                        <span>
                          <span className="font-medium">{s.label}</span> <span className="text-ink-muted">{s.detail}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex flex-col gap-3">
                  <div className="rounded-lg bg-brand p-4 text-white">
                    <p className="board text-white/75">Next step</p>
                    <p className="mt-1 font-medium">Vote on 3 getaways</p>
                    <p className="mt-0.5 text-sm text-white/75">Closes when everyone has voted</p>
                  </div>
                  <div className="rounded-lg border border-line bg-paper p-4 text-sm">
                    <p className="board text-ink-faint">Estimated per person</p>
                    <p className="mt-1 font-display text-2xl">~$290</p>
                    <p className="mt-1 flex items-center gap-1.5 text-ink-muted">
                      <Circle aria-hidden="true" className="size-2 fill-amber text-amber" /> 2 costs still unknown
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <figcaption className="mt-4 text-center text-sm text-white/55">
            Illustrative preview of Trip HQ. Trip, names and figures are examples, not real prices.
          </figcaption>
        </figure>
      </Container>
    </section>
  );
}
