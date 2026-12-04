import type { Metadata } from "next";
import { MyWorld } from "@/components/my-world/my-world";
import { Container, SampleLabel } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "My World (preview)",
  description: "A preview of TripSync's travel map, passport and photo albums, with a sample traveler.",
};

export default function MyWorldPage() {
  return (
    <Container className="pt-8 pb-20 md:pt-10 md:pb-28">
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <h1 className="font-cinema text-5xl leading-none sm:text-6xl">
          My <em className="text-brand">World</em>
        </h1>
        <div role="note" className="flex max-w-xl items-start gap-2.5 text-sm text-ink-muted">
          <SampleLabel className="mt-0.5 shrink-0">Preview</SampleLabel>
          <p>
            A sample traveler, not your travel history. Trips, companions and memories are made up, photos are from
            Unsplash, and wishlist changes stay in this browser.
          </p>
        </div>
      </div>
      <MyWorld />
    </Container>
  );
}
