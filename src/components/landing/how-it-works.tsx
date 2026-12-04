import { Lock, RefreshCw, ThumbsUp, TriangleAlert } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { Container } from "@/components/ui/primitives";
import { LIBRARY, type PhotoKey } from "@/content/photos";
import { cn } from "@/lib/cn";

/**
 * The three things TripSync does, told as chapters: a photograph of the
 * trip, with a small labeled illustration of the real feature on top of it.
 */
const CHAPTERS: { n: string; title: string; body: string; detail: string; photo: PhotoKey; demo: ReactNode }[] = [
  {
    n: "01",
    title: "Everyone checks in on their own.",
    body: "Each traveler answers a short check-in: when they're free, where they're leaving from, what they love doing and what they can spend.",
    detail: "Budgets stay private. The group only sees whether a plan fits.",
    photo: "friendsPlanning",
    demo: <CheckinDemo />,
  },
  {
    n: "02",
    title: "Find a trip everyone agrees on.",
    body: "TripSync compares the check-ins, suggests getaways that work for the group and explains the tradeoffs. Then you vote.",
    detail: "Every cost is marked as an estimate until someone confirms it.",
    photo: "coastSunset",
    demo: <VoteDemo />,
  },
  {
    n: "03",
    title: "When plans change, adjust together.",
    body: "Anyone can propose a change. TripSync checks it against everyone's limits and suggests another option if it doesn't fit.",
    detail: "Nothing in the plan changes until the whole group approves.",
    photo: "camperVan",
    demo: <PlanBDemo />,
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-heading" className="scroll-mt-20">
      <Container className="py-20 md:py-28">
        <h2 id="how-heading" className="max-w-2xl font-display text-4xl leading-tight font-medium tracking-tight text-balance sm:text-5xl">
          How a trip comes together
        </h2>

        <ol className="mt-14 flex flex-col gap-20 md:gap-28">
          {CHAPTERS.map((c, i) => {
            const photo = LIBRARY[c.photo];
            const flip = i % 2 === 1;
            return (
              <li key={c.n} className="grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
                <div className={cn("relative lg:col-span-7", flip && "lg:order-2 lg:col-start-6")}>
                  <div className="relative aspect-[4/3] overflow-hidden rounded-md sm:aspect-[16/10]">
                    <Image src={photo.src} alt={photo.alt} fill sizes="(min-width: 1024px) 55vw, 100vw" className="object-cover" />
                  </div>
                  <figure className={cn("relative -mt-16 px-4 sm:absolute sm:-bottom-10 sm:mt-0 sm:w-[22rem] sm:px-0", flip ? "sm:-left-6" : "sm:-right-6")}>
                    {c.demo}
                    <figcaption className="sr-only">Illustration with sample data</figcaption>
                  </figure>
                </div>
                <div className={cn("lg:col-span-5", flip ? "lg:order-1 lg:pr-6" : "lg:pl-10")}>
                  <p className="font-cinema text-6xl text-brand/80 italic">{c.n}</p>
                  <h3 className="mt-2 font-display text-3xl leading-tight font-medium tracking-tight text-balance sm:text-4xl">{c.title}</h3>
                  <p className="mt-4 max-w-md text-lg leading-relaxed text-ink-muted">{c.body}</p>
                  <p className="mt-5 max-w-md border-l-2 border-peach-deep pl-4 text-sm text-ink">{c.detail}</p>
                </div>
              </li>
            );
          })}
        </ol>
        <p className="mt-16 text-sm text-ink-faint">Illustrations use sample data.</p>
      </Container>
    </section>
  );
}

function CheckinDemo() {
  return (
    <div className="mx-auto w-full max-w-sm rounded-lg bg-paper p-5 shadow-lift">
      <div className="flex items-center justify-between">
        <p className="board text-ink-faint">Check-in · step 5</p>
        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-mist">
          <span className="block h-full w-[42%] bg-brand" />
        </span>
      </div>
      <p className="mt-4 font-display text-xl font-medium">What&rsquo;s your vibe?</p>
      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
        {[
          ["Outdoors", true],
          ["Food", true],
          ["Nightlife", false],
          ["Culture", false],
          ["Chill", true],
          ["Adventure", false],
        ].map(([label, on]) => (
          <span
            key={label as string}
            className={`rounded-md border px-2 py-2 text-center ${on ? "border-brand bg-brand-soft font-medium text-brand-deep" : "border-line text-ink-muted"}`}
          >
            {label}
          </span>
        ))}
      </div>
      <p className="mt-4 flex items-center gap-2 rounded-md bg-mist px-3 py-2 text-xs text-ink-muted">
        <Lock aria-hidden="true" className="size-3.5 text-brand" /> Only you see your budget.
      </p>
    </div>
  );
}

function VoteDemo() {
  const options = [
    { name: "Yosemite cabins", votes: 3, pct: 60 },
    { name: "Big Sur camping", votes: 2, pct: 40 },
  ];
  return (
    <div className="mx-auto w-full max-w-sm rounded-lg bg-paper p-5 shadow-lift">
      <p className="board text-ink-faint">Group vote · closed</p>
      <ul className="mt-4 space-y-3">
        {options.map((o, i) => (
          <li key={o.name}>
            <div className="flex items-baseline justify-between text-sm">
              <span className={i === 0 ? "font-semibold" : "text-ink-muted"}>{o.name}</span>
              <span className="text-ink-faint">{o.votes} votes</span>
            </div>
            <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-mist">
              <span className={`block h-full ${i === 0 ? "bg-brand" : "bg-haze"}`} style={{ width: `${o.pct}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex items-center gap-2 border-t border-line pt-4 text-sm">
        <ThumbsUp aria-hidden="true" className="size-4 text-success" />
        Plan approved by all 5
      </div>
      <div className="mt-3 flex items-center justify-between rounded-md border border-dashed border-line px-3 py-2 text-sm">
        <span>Book the cabin</span>
        <span className="board rounded-sm bg-amber-soft px-1.5 py-0.5 text-amber-ink">Not yet confirmed</span>
      </div>
    </div>
  );
}

function PlanBDemo() {
  return (
    <div className="mx-auto w-full max-w-sm space-y-3 drop-shadow-xl">
      <div className="rounded-lg bg-paper p-5 shadow-lift">
        <p className="board text-ink-faint">Proposal</p>
        <p className="mt-2 font-display text-lg font-medium">Upgrade to the lakeside cabin</p>
        <p className="mt-1 text-sm text-ink-muted">
          ~$310 → ~$360 per person <span className="text-ink-faint">· estimated</span>
        </p>
        <p className="mt-3 flex items-center gap-2 rounded-md bg-coral-soft px-3 py-2 text-sm text-coral-ink">
          <TriangleAlert aria-hidden="true" className="size-4" /> Over a traveler&rsquo;s firm budget
        </p>
      </div>
      <div className="ml-6 rounded-xl border border-brand/30 bg-brand-soft p-5">
        <p className="board flex items-center gap-1.5 text-brand-deep">
          <RefreshCw aria-hidden="true" className="size-3.5" /> Another option
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink">
          Keep the lake view with a smaller cabin, and swap one dinner out for a group cookout.
        </p>
        <p className="mt-2 text-sm font-medium text-success">Fits everyone&rsquo;s limits</p>
      </div>
    </div>
  );
}
