import type { Metadata } from "next";
import Image from "next/image";
import { CommunityHub } from "@/components/community/hub";
import { ButtonLink } from "@/components/ui/button";
import { Container, SampleLabel } from "@/components/ui/primitives";
import { LIBRARY } from "@/content/photos";
import { LOCAL_PHOTOS } from "@/content/credits";
import { BERKELEY_TRIPS } from "@/content/samples/community";

export const metadata: Metadata = {
  title: "Community (preview)",
  description: "A preview of TripSync's trip discovery, with sample trips.",
};

export default function CommunityPage() {
  return (
    <>
      <Container className="pt-12 md:pt-16">
        <div className="grid gap-6 border-b border-line pb-8 lg:grid-cols-12 lg:items-end">
          <h1 className="font-cinema text-6xl leading-[0.92] tracking-[-0.01em] sm:text-7xl lg:col-span-7 lg:text-8xl">
            Find your next <em className="text-brand">trip.</em>
          </h1>
          <div role="note" className="max-w-md text-sm leading-relaxed text-ink-muted lg:col-span-5">
            <SampleLabel>Preview</SampleLabel>
            <p className="mt-3">
              Every trip, traveler, tip and budget on this page is made-up sample content, and the photos are from
              Unsplash. Saved ideas stay in this browser. &ldquo;Make it yours&rdquo; starts a real trip with only the
              destination filled in.
            </p>
          </div>
        </div>

        <div className="mt-2">
          <CommunityHub />
        </div>
      </Container>

      <CampusPreview />
    </>
  );
}

function CampusPreview() {
  const photo = LOCAL_PHOTOS.berkeley;
  return (
    <section aria-labelledby="campus-heading" className="mt-24 border-t border-line bg-paper md:mt-32">
      <div className="grid lg:grid-cols-2">
        <div className="relative min-h-80 lg:min-h-[36rem]">
          <Image src={photo.src} alt={photo.alt} fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover object-[33%_50%]" />
          <p className="absolute bottom-3 left-3 rounded-sm bg-midnight/70 px-2 py-1 text-[0.7rem] text-white/85">
            Photo: {photo.author}, {photo.license}
          </p>
        </div>
        <div className="flex flex-col justify-center px-5 py-14 sm:px-12 lg:px-16">
          <div>
            <SampleLabel>Preview</SampleLabel>
          </div>
          <h2 id="campus-heading" className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance sm:text-5xl">
            Trips from campus
          </h2>
          <p className="mt-4 max-w-md leading-relaxed text-ink-muted">
            A Berkeley travel community would collect weekend trips that start from the Bay Area, fit around breaks and
            work on a student budget. This is a design preview. There&rsquo;s no real community, membership or
            endorsement yet, and other campuses would work the same way.
          </p>
          <ul className="mt-8 divide-y divide-line border-y border-line">
            {BERKELEY_TRIPS.map((t) => (
              <li key={t.id} className="flex items-center gap-4 py-3">
                <div className="relative size-14 shrink-0 overflow-hidden rounded-sm">
                  <Image src={LIBRARY[t.cover].src} alt="" fill sizes="56px" className="object-cover" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium">{t.title}</p>
                  <p className="text-sm text-ink-faint">
                    {t.destination} · {t.nights} {t.nights === 1 ? "night" : "nights"} · shared by {t.contributor.name} (sample)
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <ButtonLink href="/plan" className="mt-8 self-start">
            Plan a trip with friends
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
