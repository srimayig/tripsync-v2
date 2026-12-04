import { GraduationCap, Info } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { CommunityHub } from "@/components/community/hub";
import { ButtonLink } from "@/components/ui/button";
import { Container, SampleLabel } from "@/components/ui/primitives";
import { LIBRARY } from "@/content/photos";
import { BERKELEY_TRIPS } from "@/content/samples/community";

export const metadata: Metadata = {
  title: "Community Hub (preview)",
  description: "An interactive preview of TripSync's community discovery, with sample trips.",
};

export default function CommunityPage() {
  return (
    <>
      <section className="relative isolate overflow-hidden bg-midnight text-white">
        <Image src={LIBRARY.friendsHike.src} alt="" fill preload sizes="100vw" className="-z-20 object-cover opacity-45" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-midnight via-midnight/80 to-midnight/20" />
        <Container className="py-16 md:py-24">
          <p className="board text-sky">Community Hub · Discover</p>
          <h1 className="mt-4 max-w-2xl font-display text-5xl leading-[1.02] font-medium tracking-tight text-balance sm:text-6xl">
            Steal a great trip <em className="font-normal text-peach italic">idea.</em>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/80">
            Browse trips other groups loved, save the ones you like, and turn any of them into your own group plan.
          </p>
        </Container>
      </section>

      <Container>
        <div role="note" className="mt-6 flex items-start gap-3 rounded-lg border border-peach-deep/60 bg-peach/40 px-4 py-3 text-sm">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink" />
          <p>
            <span className="font-semibold">Interactive preview.</span> Every trip, traveler, tip and budget range here is
            fictional sample content, and photos are from Unsplash. Saving ideas stays in this browser. &ldquo;Make it
            yours&rdquo; starts a real trip with only the destination filled in.
          </p>
        </div>

        <div className="mt-6">
          <CommunityHub />
        </div>

        <CampusPreview />
      </Container>
    </>
  );
}

function CampusPreview() {
  return (
    <section aria-labelledby="campus-heading" className="my-20 overflow-hidden rounded-card bg-midnight text-white md:my-28">
      <div className="grid lg:grid-cols-[1fr_1.1fr]">
        <div className="p-8 sm:p-12">
          <div className="flex items-center gap-2">
            <SampleLabel>Preview</SampleLabel>
            <p className="board text-sky">Campus communities</p>
          </div>
          <h2 id="campus-heading" className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance">
            <GraduationCap aria-hidden="true" className="mr-2 inline size-8 align-[-0.1em] text-lilac" />
            Berkeley travel community
          </h2>
          <p className="mt-4 max-w-md leading-relaxed text-white/75">
            A place for students to swap weekend escapes that work from campus: carpool-friendly, break-friendly and
            budget-friendly. This is a design preview. There&rsquo;s no live community, membership or endorsement yet.
          </p>
          <ul className="mt-8 space-y-3">
            {[
              "Weekend escapes that start from the Bay Area",
              "Trips timed around academic breaks",
              "Tips from students who've done the drive",
            ].map((t) => (
              <li key={t} className="flex items-center gap-3 text-sm text-white/85">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-peach" />
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-8 text-sm text-white/55">Other campus communities would follow the same model.</p>
        </div>
        <div className="bg-midnight-soft p-8 sm:p-12">
          <p className="board text-lilac">Sample trips from the Berkeley preview</p>
          <ul className="mt-5 space-y-4">
            {BERKELEY_TRIPS.map((t) => (
              <li key={t.id} className="flex items-center gap-4">
                <div className="relative size-16 shrink-0 overflow-hidden rounded-lg">
                  <Image src={LIBRARY[t.cover].src} alt="" fill sizes="64px" className="object-cover" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium">{t.title}</p>
                  <p className="text-sm text-white/60">
                    {t.destination} · {t.nights} {t.nights === 1 ? "night" : "nights"} · by {t.contributor.name} (sample)
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <ButtonLink href="/plan" variant="inverse" className="mt-8">
            Plan a trip with your friends
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
