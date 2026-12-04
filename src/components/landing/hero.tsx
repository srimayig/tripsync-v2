import { ArrowRight, Check } from "lucide-react";
import Image from "next/image";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/primitives";
import { LIBRARY } from "@/content/photos";

/** Travelers in the illustrative group-sync card (initials only, fictional). */
const CREW = ["AK", "JM", "SR", "TP", "LW"];

export function Hero() {
  return (
    <section className="relative overflow-hidden bg-midnight text-white">
      {/* Faint flight path behind the composition. */}
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full opacity-30" preserveAspectRatio="none" viewBox="0 0 1200 700">
        <path d="M-20 560 C 260 420, 520 640, 760 360 S 1120 120, 1240 80" fill="none" stroke="var(--color-lilac)" strokeWidth="1.5" strokeDasharray="2 10" strokeLinecap="round" />
      </svg>

      <Container className="relative grid items-center gap-14 pt-14 pb-20 md:pt-20 lg:grid-cols-[1.1fr_1fr] lg:gap-10 lg:pb-28">
        <div className="max-w-xl motion-safe:animate-[fade-up_0.7s_var(--ease-out-soft)_both]">
          <p className="board text-sky">Group travel, finally coordinated</p>
          <h1 className="mt-5 font-display text-6xl leading-[0.98] font-medium tracking-tight text-balance sm:text-7xl lg:text-[5.5rem]">
            Every trip, <em className="font-normal text-peach italic">in sync.</em>
          </h1>
          <p className="mt-7 max-w-md text-xl leading-relaxed text-pretty text-white/80">
            The AI travel concierge that gets the whole group to yes.
          </p>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/plan" size="lg" variant="inverse">
              Plan a trip
              <ArrowRight aria-hidden="true" className="size-4" />
            </ButtonLink>
            <ButtonLink href="/community" size="lg" className="border border-white/25 bg-transparent text-white shadow-none hover:bg-white/10 hover:shadow-none">
              Explore TripSync
            </ButtonLink>
          </div>
          <p className="mt-8 max-w-md text-sm leading-relaxed text-white/60">
            Everyone checks in privately. TripSync reconciles budgets, dates and must-haves, then the group votes
            and approves. No chatbot to prompt.
          </p>
        </div>

        <div className="relative mx-auto w-full max-w-md lg:max-w-none">
          {/* Airplane window */}
          <div className="relative mx-auto aspect-[3/4] w-[78%] max-w-sm rounded-[46%/34%] bg-midnight-soft p-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08),0_40px_80px_-30px_rgb(0_0_0/0.7)] sm:p-5">
            <div className="relative h-full overflow-hidden rounded-[44%/32%] ring-1 ring-black/40">
              <Image
                src={LIBRARY.yosemiteValley.src}
                alt={LIBRARY.yosemiteValley.alt}
                fill
                preload
                sizes="(min-width: 1024px) 30vw, 70vw"
                className="object-cover"
              />
              <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-white/15 via-transparent to-midnight/30" />
            </div>
            {/* Window shade */}
            <div aria-hidden="true" className="absolute inset-x-[28%] top-2 h-1.5 rounded-full bg-white/15" />
          </div>

          {/* Illustrative group-sync boarding pass */}
          <figure className="absolute -bottom-8 left-0 w-[min(19rem,88%)] overflow-hidden rounded-xl bg-paper text-ink shadow-lift sm:-left-4">
            <div className="flex items-center justify-between bg-brand px-4 py-2 text-white">
              <span className="board">Group sync</span>
              <span className="board text-white/80">Sample</span>
            </div>
            <div className="p-4">
              <p className="font-display text-lg leading-snug font-medium">Yosemite · 3 nights</p>
              <div className="mt-3 flex items-center gap-2">
                <div className="flex -space-x-1.5">
                  {CREW.map((c) => (
                    <span key={c} aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-brand-soft text-[0.6rem] font-semibold text-brand-deep ring-2 ring-paper">
                      {c}
                    </span>
                  ))}
                </div>
                <span className="text-xs text-ink-muted">5 of 5 checked in</span>
              </div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {["Dates overlap for everyone", "Fits every budget (estimated)"].map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <Check aria-hidden="true" className="size-4 text-success" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <figcaption className="sr-only">Illustrative example of a group sync summary, not a real trip.</figcaption>
          </figure>

          {/* Departure tag */}
          <div aria-hidden="true" className="absolute top-6 right-0 hidden rotate-3 rounded-lg border border-white/15 bg-midnight-soft/90 px-3 py-2 sm:block">
            <p className="board text-sky">Next stop</p>
            <p className="font-mono text-sm text-white">BAY AREA → YOSEMITE</p>
          </div>
        </div>
      </Container>
    </section>
  );
}
