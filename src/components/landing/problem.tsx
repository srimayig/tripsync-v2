import { Container } from "@/components/ui/primitives";

export function Problem() {
  return (
    <section className="border-y border-line bg-sand/70">
      <Container className="grid gap-10 py-20 md:py-28 lg:grid-cols-[1.4fr_1fr] lg:items-end">
        <p className="font-display text-3xl leading-tight font-normal text-balance text-ink sm:text-4xl lg:text-5xl">
          Six friends. Six budgets nobody says out loud. Forty messages later,{" "}
          <span className="text-terracotta-ink italic">still no plan.</span>
        </p>
        <div className="space-y-4 text-base leading-relaxed text-ink-muted">
          <p>
            Group trips stall in the gap between what people want and what they can quietly
            afford. Someone ends up doing hours of research, guessing at prices, and chasing
            replies.
          </p>
          <p className="text-ink">
            TripSync does that work — and keeps everyone&rsquo;s limits private while it does.
          </p>
        </div>
      </Container>
    </section>
  );
}
