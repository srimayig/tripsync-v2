import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { Container, Eyebrow, Pill } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Start planning",
  description: "Create a trip and invite your group to a quick, private check-in.",
};

const CHECK_IN = [
  { title: "Where & when", body: "A destination or open to ideas, where you’re leaving from, dates and flexibility." },
  { title: "Your all-in budget", body: "The most you’d spend in total. Private to you." },
  { title: "The vibe", body: "Atmosphere, experiences and pace — picked from visual cards." },
  { title: "Getting there & staying", body: "Transport you’re open to and where you’d sleep." },
  { title: "Needs & non-negotiables", body: "Dietary and accessibility needs, and what’s a hard limit versus a nice-to-have." },
] as const;

export default function PlanPage() {
  return (
    <Container className="py-16 md:py-24">
      <div className="mx-auto max-w-2xl">
        <Pill tone="sun">In development</Pill>
        <h1 className="mt-5 font-display text-4xl leading-tight font-medium tracking-tight text-balance sm:text-5xl">
          Trip Check-In is almost ready.
        </h1>
        <p className="mt-5 text-lg leading-relaxed text-ink-muted">
          You&rsquo;ll create a trip, share an invite link, and each traveler completes a short
          check-in on their own. Here&rsquo;s what it will cover:
        </p>

        <Eyebrow className="mt-12">The check-in</Eyebrow>
        <ol className="mt-4 border-t border-line">
          {CHECK_IN.map((step, i) => (
            <li key={step.title} className="flex gap-5 border-b border-line py-5">
              <span className="font-display text-xl text-terracotta">{i + 1}</span>
              <div>
                <h2 className="font-medium text-ink">{step.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <ButtonLink href="/" variant="secondary" className="mt-10">
          <span aria-hidden="true">←</span> Back to home
        </ButtonLink>
      </div>
    </Container>
  );
}
