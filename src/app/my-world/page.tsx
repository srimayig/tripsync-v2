import { Info } from "lucide-react";
import type { Metadata } from "next";
import { MyWorld } from "@/components/my-world/my-world";
import { Container } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "My World (preview)",
  description: "An interactive preview of TripSync's travel passport, map and memories, with a sample traveler.",
};

export default function MyWorldPage() {
  return (
    <>
      <section className="border-b border-line bg-paper">
        <Container className="py-14 md:py-20">
          <p className="board text-brand">My World · Remember</p>
          <h1 className="mt-4 max-w-3xl font-display text-5xl leading-[1.02] font-medium tracking-tight text-balance sm:text-6xl">
            Everywhere you&rsquo;ve been, <em className="font-normal text-brand italic">together.</em>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-muted">
            A digital passport, a map of your trips and the albums that go with them, so the trip doesn&rsquo;t end when
            you get home.
          </p>
          <div role="note" className="mt-8 flex max-w-2xl items-start gap-3 rounded-lg border border-peach-deep/60 bg-peach/40 px-4 py-3 text-sm">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <p>
              <span className="font-semibold">Interactive preview with a sample traveler.</span> These trips, companions
              and memories are fictional, not your travel history, and the photos are from Unsplash. Wishlist changes
              stay in this browser.
            </p>
          </div>
        </Container>
      </section>
      <Container className="py-14 md:py-20">
        <MyWorld />
      </Container>
    </>
  );
}
