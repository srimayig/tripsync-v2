import { Check, Lock, RefreshCw, ThumbsUp, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Container } from "@/components/ui/primitives";

/**
 * The three product pillars. Each pairs a promise with a small, labeled
 * illustration of the real feature behind it.
 */
const PILLARS: { n: string; title: string; body: string; points: string[]; demo: ReactNode }[] = [
  {
    n: "01",
    title: "Know every traveller.",
    body: "Each person answers a short visual check-in: dates, departure city, vibe, pace, must-haves and an all-in budget only they can see.",
    points: ["Private budgets, shared outcomes", "Hard limits are never quietly overridden"],
    demo: <CheckinDemo />,
  },
  {
    n: "02",
    title: "Vote, book, go.",
    body: "TripSync builds getaway options that fit the group. Everyone votes, the plan is approved together, and bookings become clear tasks.",
    points: ["Secret ballots, visible results", "Every cost labeled estimated or confirmed"],
    demo: <VoteDemo />,
  },
  {
    n: "03",
    title: "Always a plan B.",
    body: "Plans change. Propose a swap and TripSync checks it against everyone's constraints, then suggests compatible alternatives when something breaks.",
    points: ["Before-and-after cost per person", "Nothing changes until everyone approves"],
    demo: <PlanBDemo />,
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20">
      <Container className="py-20 md:py-28">
        <div className="max-w-2xl">
          <p className="board text-brand">How TripSync works</p>
          <h2 className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance sm:text-5xl">
            The hard part of group travel, <em className="font-normal text-brand italic">handled.</em>
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-ink-muted">
            AI does the reconciling in the background. Your group keeps every decision that matters.
          </p>
        </div>

        <ol className="mt-16 space-y-6">
          {PILLARS.map((p) => (
            <li key={p.n} className="grid overflow-hidden rounded-card border border-line bg-paper lg:grid-cols-[1fr_1.05fr]">
              <div className="flex flex-col p-7 sm:p-10">
                <p className="font-mono text-sm text-brand">{p.n}</p>
                <h3 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">{p.title}</h3>
                <p className="mt-4 max-w-md leading-relaxed text-ink-muted">{p.body}</p>
                <ul className="mt-6 space-y-2 text-sm">
                  {p.points.map((pt) => (
                    <li key={pt} className="flex items-center gap-2.5">
                      <Check aria-hidden="true" className="size-4 shrink-0 text-brand" />
                      {pt}
                    </li>
                  ))}
                </ul>
              </div>
              <figure className="flex flex-col justify-center bg-mist/70 p-6 sm:p-10">
                {p.demo}
                <figcaption className="board mt-4 text-center text-ink-faint">Illustration · sample data</figcaption>
              </figure>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

function CheckinDemo() {
  return (
    <div className="mx-auto w-full max-w-sm rounded-xl bg-paper p-5 shadow-soft">
      <div className="flex items-center justify-between">
        <p className="board text-ink-faint">Check-in · step 5 of 12</p>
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
        <Lock aria-hidden="true" className="size-3.5 text-brand" /> Your budget is private. The group only sees whether a plan fits.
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
    <div className="mx-auto w-full max-w-sm rounded-xl bg-paper p-5 shadow-soft">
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
    <div className="mx-auto w-full max-w-sm space-y-3">
      <div className="rounded-xl bg-paper p-5 shadow-soft">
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
          <RefreshCw aria-hidden="true" className="size-3.5" /> Plan B
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink">
          Keep the lake view with a smaller cabin, and swap one dinner out for a group cookout.
        </p>
        <p className="mt-2 text-sm font-medium text-success">Works with everyone&rsquo;s constraints</p>
      </div>
    </div>
  );
}
