import { ArrowRight } from "lucide-react";
import { HeaderOverHero } from "@/components/layout/header-frame";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/primitives";
import { HeroVideo } from "./hero-video";

/**
 * Full-bleed cinematic hero. The header floats over it on the home page, so
 * the section is pulled up under the header (-mt-16) and padded back down.
 */
export function Hero() {
  return (
    <section className="relative isolate -mt-16 flex min-h-[88svh] flex-col overflow-hidden bg-midnight text-white md:min-h-[92svh]">
      <HeaderOverHero />
      <HeroVideo />
      {/* Legibility: darken the left and bottom where the type sits; leave the sky open. */}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-midnight/70 via-midnight/20 to-transparent" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-1/2 bg-gradient-to-t from-midnight/75 to-transparent" />
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-32 bg-gradient-to-b from-midnight/55 to-transparent" />

      <Container className="relative flex flex-1 flex-col justify-end pt-32 pb-24 sm:pb-28 md:pt-40">
        <div className="max-w-3xl motion-safe:animate-[fade-up_0.9s_var(--ease-out-soft)_both]">
          <h1 className="font-cinema text-[3.6rem] leading-[0.92] tracking-[-0.01em] text-balance sm:text-8xl lg:text-[8.5rem]">
            Every trip, <em className="text-peach">in sync.</em>
          </h1>
          <p className="mt-6 max-w-xl text-xl leading-snug font-medium text-pretty text-white sm:text-2xl">
            The AI travel concierge that gets the whole group to yes.
          </p>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-pretty text-white/85 sm:text-lg">
            Plan a getaway with friends. Everyone shares what they want, TripSync finds trips that fit, and you decide
            together.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/plan" size="lg" variant="inverse">
              Plan a trip
              <ArrowRight aria-hidden="true" className="size-4" />
            </ButtonLink>
            <ButtonLink href="#how-it-works" size="lg" variant="glass">
              See how it works
            </ButtonLink>
          </div>
        </div>
      </Container>
      <p className="absolute right-5 bottom-5 text-[0.7rem] text-white/60 sm:right-8 sm:bottom-8">
        Footage: Amalfi Coast, Paris, Kyoto, Dolomites ·{" "}
        <a href="/credits" className="underline underline-offset-2 hover:text-white">
          Credits
        </a>
      </p>
    </section>
  );
}
