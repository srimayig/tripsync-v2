import Image from "next/image";
import { Container, Eyebrow } from "@/components/ui/primitives";
import { PHOTOS } from "@/content/photos";

const STEPS = [
  {
    title: "Check in, privately",
    body: "A quick visual quiz: dates, departure city, vibe, pace, must-haves, and your real all-in budget — which only you see.",
  },
  {
    title: "Group Sync",
    body: "TripSync finds the overlap: compatible dates, shared interests, and the budget that works for everyone. Hard limits are never quietly overridden.",
  },
  {
    title: "One plan, in Trip HQ",
    body: "Feasible getaway options with tradeoffs explained, then a shared itinerary and budget the whole group can refine and approve.",
  },
] as const;

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20">
      <Container className="py-20 md:py-28">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.15fr] lg:gap-20">
          <div>
            <Eyebrow>How it works</Eyebrow>
            <h2 className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance sm:text-5xl">
              From &ldquo;we should go somewhere&rdquo; to a plan everyone said yes to.
            </h2>
            <div className="relative mt-10 hidden aspect-[4/3] overflow-hidden rounded-card lg:block">
              <Image
                src={PHOTOS.alpineLake.src}
                alt={PHOTOS.alpineLake.alt}
                fill
                sizes="40vw"
                className="object-cover"
              />
            </div>
          </div>

          <ol className="flex flex-col">
            {STEPS.map((step, i) => (
              <li
                key={step.title}
                className="grid grid-cols-[3.5rem_1fr] gap-4 border-t border-line py-8 last:border-b"
              >
                <span className="font-display text-4xl leading-none font-light text-terracotta">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3 className="font-display text-2xl font-medium text-ink">{step.title}</h3>
                  <p className="mt-2 leading-relaxed text-ink-muted">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Container>
    </section>
  );
}
