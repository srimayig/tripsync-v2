import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { Container, Eyebrow } from "@/components/ui/primitives";
import { LIBRARY, PHOTOS } from "@/content/photos";
import { getCommunityTrip } from "@/content/samples/community";
import { requireUser } from "@/server/auth";
import { NewTripForm } from "./new-trip-form";

export const metadata: Metadata = {
  title: "Start planning",
  description: "Create a trip and invite your group to a quick, private check-in.",
};

export default function PlanPage({ searchParams }: PageProps<"/plan">) {
  return (
    <Container className="grid gap-12 py-12 md:py-20 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
      <div className="lg:sticky lg:top-28 lg:self-start">
        <Eyebrow>New trip</Eyebrow>
        <h1 className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance sm:text-5xl">
          Let’s get the group somewhere good.
        </h1>
        <p className="mt-5 max-w-md text-lg leading-relaxed text-ink-muted">
          Three quick questions to set up the trip. Then you check in, share one link, and TripSync starts lining up
          everyone’s answers.
        </p>
        <div className="relative mt-10 hidden aspect-[4/3] overflow-hidden rounded-card lg:block">
          <Image src={PHOTOS.oldTown.src} alt={PHOTOS.oldTown.alt} fill sizes="40vw" className="object-cover" />
        </div>
      </div>
      <Suspense fallback={<div className="h-[32rem]" />}>
        <AuthorizedForm searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function AuthorizedForm({ searchParams }: { searchParams: PageProps<"/plan">["searchParams"] }) {
  const { from } = await searchParams;
  // Only known sample ids are honored; nothing from the URL is used directly.
  const sample = typeof from === "string" ? getCommunityTrip(from) : null;
  await requireUser(sample ? `/plan?from=${encodeURIComponent(sample.id)}` : "/plan");
  return (
    <NewTripForm
      key={sample?.id ?? "blank"}
      inspiration={
        sample
          ? { title: sample.title, destination: sample.plannerDestination, photo: LIBRARY[sample.cover] }
          : null
      }
    />
  );
}
