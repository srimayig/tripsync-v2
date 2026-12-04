import { ArrowRight } from "lucide-react";
import Image from "next/image";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/primitives";
import { LIBRARY } from "@/content/photos";

export function FinalCta() {
  return (
    <section className="relative isolate overflow-hidden text-white">
      <Image src={LIBRARY.friendsView.src} alt="" fill sizes="100vw" className="-z-20 object-cover" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-midnight/80 via-midnight/50 to-midnight/20" aria-hidden="true" />
      <Container className="py-28 md:py-40">
        <h2 className="max-w-2xl font-cinema text-6xl leading-[0.95] text-balance sm:text-8xl">
          Where to <em className="text-peach">next?</em>
        </h2>
        <p className="mt-6 max-w-md text-lg text-white/85">Start a trip, send one link, and let everyone check in when they can.</p>
        <ButtonLink href="/plan" variant="inverse" size="lg" className="mt-10">
          Plan a trip
          <ArrowRight aria-hidden="true" className="size-4" />
        </ButtonLink>
      </Container>
    </section>
  );
}
