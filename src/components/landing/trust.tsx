import { Container, Eyebrow, Pill } from "@/components/ui/primitives";
import { COST_CONFIDENCE_LABEL, type CostConfidence } from "@/domain/money";

const CONFIDENCE: { level: CostConfidence; tone: "neutral" | "ocean" | "terracotta" | "forest"; body: string }[] = [
  { level: "estimated", tone: "neutral", body: "A typical price range. Good for planning, not for paying." },
  { level: "verified", tone: "ocean", body: "Checked against a real source, with the time we checked." },
  { level: "unavailable", tone: "terracotta", body: "We couldn’t find a trustworthy price — so we say so." },
  { level: "confirmed", tone: "forest", body: "Reserved by your group, with the confirmation on file." },
];

export function Trust() {
  return (
    <section>
      <Container className="grid gap-16 py-20 md:py-28 lg:grid-cols-2 lg:gap-20">
        <div>
          <Eyebrow>Honest all-in pricing</Eyebrow>
          <h2 className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance">
            A total you can trust at checkout.
          </h2>
          <p className="mt-5 leading-relaxed text-ink-muted">
            Lodging, transport, activities, food and fees — added up by code, not guessed by AI.
            Every line says exactly how sure we are.
          </p>
          <dl className="mt-8 grid gap-4 sm:grid-cols-2">
            {CONFIDENCE.map((item) => (
              <div key={item.level} className="rounded-card border border-line p-4">
                <dt>
                  <Pill tone={item.tone}>{COST_CONFIDENCE_LABEL[item.level]}</Pill>
                </dt>
                <dd className="mt-3 text-sm leading-relaxed text-ink-muted">{item.body}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex flex-col justify-center rounded-[1.75rem] bg-sun-soft/70 p-8 sm:p-10">
          <Eyebrow className="text-terracotta-ink">Private by default</Eyebrow>
          <h2 className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance">
            Your budget stays yours.
          </h2>
          <p className="mt-5 leading-relaxed text-ink-muted">
            The group sees whether a plan fits — never whose limit it hit. Individual budgets and
            sensitive needs are only shared if you choose to share them.
          </p>
        </div>
      </Container>
    </section>
  );
}
