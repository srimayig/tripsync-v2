import Image from "next/image";
import { ButtonLink } from "@/components/ui/button";
import { Container, Eyebrow, Pill } from "@/components/ui/primitives";
import { PHOTOS } from "@/content/photos";

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <Container className="grid items-center gap-12 pt-12 pb-20 md:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pb-28">
        <div className="max-w-xl">
          <Eyebrow>For friends planning a weekend away</Eyebrow>
          <h1 className="mt-5 font-display text-5xl leading-[1.02] font-medium tracking-tight text-balance text-ink sm:text-6xl lg:text-7xl">
            Affordable group escapes,{" "}
            <em className="font-normal text-forest italic">planned together.</em>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-pretty text-ink-muted">
            Everyone checks in privately. TripSync reconciles budgets, dates and must-haves into
            one getaway your whole group can actually afford — and tells you which costs are
            estimates and which are verified.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/plan" size="lg">
              Start planning
              <span aria-hidden="true">→</span>
            </ButtonLink>
            <ButtonLink href="/#how-it-works" variant="secondary" size="lg">
              See how it works
            </ButtonLink>
          </div>
          <p className="mt-6 text-sm text-ink-faint">
            No chatbot to prompt. A quick check-in, then the planning is done for you.
          </p>
        </div>

        <div className="relative">
          <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] shadow-lift sm:aspect-[5/4] lg:aspect-[4/5]">
            <Image
              src={PHOTOS.roadTrip.src}
              alt={PHOTOS.roadTrip.alt}
              fill
              preload
              sizes="(min-width: 1024px) 45vw, 100vw"
              className="object-cover"
            />
          </div>

          <div
            aria-hidden="true"
            className="absolute -bottom-6 left-4 w-[min(20rem,85%)] rounded-card border border-line/70 bg-ivory/95 p-4 shadow-lift backdrop-blur sm:left-[-1.5rem]"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold tracking-wide text-ink-faint uppercase">
                Example
              </p>
              <Pill tone="forest">Fits all 5 budgets</Pill>
            </div>
            <p className="mt-2 font-display text-lg font-medium text-ink">
              Desert road trip · 3 nights
            </p>
            <div className="mt-3 flex gap-1.5">
              {["bg-forest", "bg-ocean", "bg-terracotta", "bg-sun", "bg-forest-deep"].map(
                (color) => (
                  <span key={color} className={`size-6 rounded-full ring-2 ring-ivory ${color}`} />
                ),
              )}
              <span className="ml-1 self-center text-xs text-ink-muted">5 of 5 checked in</span>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
