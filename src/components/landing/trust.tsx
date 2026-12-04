import { Pill } from "@/components/ui/primitives";
import { Container } from "@/components/ui/primitives";
import { COST_CONFIDENCE_LABEL, type CostConfidence } from "@/domain/money";

const CONFIDENCE: { level: CostConfidence; tone: "neutral" | "info" | "danger" | "success"; body: string }[] = [
  { level: "estimated", tone: "neutral", body: "A typical price. Good for planning, not for paying." },
  { level: "verified", tone: "info", body: "Checked against a real source, with the date we checked." },
  { level: "unavailable", tone: "danger", body: "We couldn’t find a price we trust, so we say so." },
  { level: "confirmed", tone: "success", body: "Your group booked it and has the confirmation." },
];

export function Trust() {
  return (
    <section className="border-t border-line">
      <Container className="grid gap-14 py-20 md:py-28 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-5">
          <h2 className="font-display text-4xl leading-tight font-medium tracking-tight text-balance">Know what the trip will cost.</h2>
          <p className="mt-5 max-w-md leading-relaxed text-ink-muted">
            Lodging, transport, activities, food and fees, added up per person. Each cost says how sure we are about it.
          </p>
          <div className="mt-10 border-t border-line pt-8">
            <h2 className="font-display text-2xl font-medium tracking-tight">Your budget stays yours.</h2>
            <p className="mt-3 max-w-md leading-relaxed text-ink-muted">
              The group sees whether a plan fits, not whose limit it hit. Your budget and personal needs aren&rsquo;t shown
              to other travelers.
            </p>
          </div>
        </div>
        <dl className="divide-y divide-line border-y border-line lg:col-span-6 lg:col-start-7">
          {CONFIDENCE.map((item) => (
            <div key={item.level} className="grid gap-2 py-5 sm:grid-cols-[9rem_1fr] sm:items-baseline">
              <dt>
                <Pill tone={item.tone}>{COST_CONFIDENCE_LABEL[item.level]}</Pill>
              </dt>
              <dd className="leading-relaxed text-ink-muted">{item.body}</dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}
