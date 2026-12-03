import { Container, Eyebrow, Pill } from "@/components/ui/primitives";

const LATER = [
  { title: "Discover", body: "Browse getaways that match your crew." },
  { title: "Community Hub", body: "Shared itineraries from campus travelers." },
  { title: "My World", body: "A personal map of everywhere you’ve been." },
  { title: "Memories", body: "Albums that build themselves from the trip." },
  { title: "Booking & payments", body: "Book and split costs in one step." },
  { title: "On-trip concierge", body: "Heads-ups and fixes while you travel." },
] as const;

export function Roadmap() {
  return (
    <section id="roadmap" className="scroll-mt-20 border-t border-line">
      <Container className="py-20 md:py-24">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <Eyebrow>Further down the road</Eyebrow>
            <h2 className="mt-4 font-display text-3xl font-medium tracking-tight sm:text-4xl">
              Coming later
            </h2>
          </div>
          <p className="max-w-sm text-sm text-ink-muted">
            We&rsquo;re focused on getting one great group getaway right first.
          </p>
        </div>
        <ul className="mt-10 grid border-t border-line sm:grid-cols-2 lg:grid-cols-3">
          {LATER.map((item) => (
            <li key={item.title} className="flex items-start justify-between gap-4 border-b border-line py-5 sm:pr-8">
              <div>
                <h3 className="font-medium text-ink">{item.title}</h3>
                <p className="mt-1 text-sm text-ink-muted">{item.body}</p>
              </div>
              <Pill className="shrink-0">Coming soon</Pill>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
