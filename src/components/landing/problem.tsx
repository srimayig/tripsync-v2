import { Container } from "@/components/ui/primitives";

/** The scattered tools a group trip usually spans. */
const SCATTER = [
  { label: "The group chat", note: "312 unread", rotate: "-rotate-3" },
  { label: "A shared spreadsheet", note: "Who edited the budget?", rotate: "rotate-2" },
  { label: "A poll", note: "4 options, 2 votes", rotate: "-rotate-1" },
  { label: "Booking tabs", note: "Is this price still real?", rotate: "rotate-3" },
  { label: "Payment requests", note: "Who owes whom?", rotate: "-rotate-2" },
];

export function Problem() {
  return (
    <section className="border-b border-line">
      <Container className="grid gap-14 py-20 md:py-28 lg:grid-cols-[1fr_1fr] lg:items-center">
        <div>
          <p className="board text-brand">The problem</p>
          <h2 className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance sm:text-5xl">
            Group trips die in the group chat.
          </h2>
          <div className="mt-6 max-w-lg space-y-4 text-lg leading-relaxed text-ink-muted">
            <p>
              Someone can&rsquo;t afford the Airbnb but won&rsquo;t say so. Two people want the beach, three want the
              mountains. The dates never quite line up, and the planner ends up doing everything.
            </p>
            <p className="text-ink">
              TripSync does the coordination work, so the group spends its energy deciding, not chasing.
            </p>
          </div>
        </div>

        <ul aria-label="Where group planning usually happens" className="relative flex flex-wrap justify-center gap-4 lg:justify-start">
          {SCATTER.map((s) => (
            <li key={s.label} className={`${s.rotate} w-52 rounded-lg border border-line bg-paper px-4 py-3 shadow-soft`}>
              <p className="font-medium text-ink">{s.label}</p>
              <p className="mt-0.5 text-sm text-ink-faint">{s.note}</p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
