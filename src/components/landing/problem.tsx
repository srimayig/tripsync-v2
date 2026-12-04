import { Container } from "@/components/ui/primitives";

/** Where group planning usually happens today. Notes are illustrative. */
const SCATTER = [
  { label: "Group chat", note: "312 unread" },
  { label: "Spreadsheet", note: "Who changed the budget?" },
  { label: "Poll", note: "4 options, 2 votes" },
  { label: "Booking tabs", note: "Is this price still real?" },
];

export function Problem() {
  return (
    <section className="border-b border-line bg-paper">
      <Container className="grid gap-10 py-16 md:py-24 lg:grid-cols-12 lg:items-end">
        <h2 className="font-display text-4xl leading-[1.05] font-medium tracking-tight text-balance sm:text-6xl lg:col-span-7">
          Most group trips never leave the group chat.
        </h2>
        <p className="max-w-md text-lg leading-relaxed text-ink-muted lg:col-span-5">
          Someone can&rsquo;t afford the Airbnb but won&rsquo;t say so. Half the group wants the beach. The dates never line
          up, and one person ends up planning everything.
        </p>
        <ul aria-label="Where group planning usually happens" className="grid grid-cols-2 border-t border-line sm:grid-cols-4 lg:col-span-12">
          {SCATTER.map((s) => (
            <li key={s.label} className="border-b border-line py-5 pr-4 sm:border-b-0 sm:border-r sm:pl-5 sm:first:pl-0 sm:last:border-r-0">
              <p className="font-medium text-ink">{s.label}</p>
              <p className="mt-1 text-sm text-ink-faint line-through decoration-coral/60">{s.note}</p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
