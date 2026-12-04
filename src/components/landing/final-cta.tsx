import { ArrowRight } from "lucide-react";
import Image from "next/image";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/primitives";
import { LIBRARY } from "@/content/photos";

export function FinalCta() {
  return (
    <section className="pb-20 md:pb-28">
      <Container>
        <div className="relative isolate overflow-hidden rounded-card px-6 py-20 text-center sm:px-12 md:py-28">
          <Image src={LIBRARY.friendsView.src} alt="" fill sizes="(min-width: 1152px) 1100px, 100vw" className="-z-20 object-cover" />
          <div className="absolute inset-0 -z-10 bg-midnight/70" aria-hidden="true" />
          <p className="board text-sky">Ready when your group is</p>
          <h2 className="mx-auto mt-4 max-w-2xl font-display text-4xl leading-tight font-medium tracking-tight text-balance text-white sm:text-6xl">
            Every trip, <em className="font-normal text-peach italic">in sync.</em>
          </h2>
          <p className="mx-auto mt-5 max-w-md text-lg text-white/80">
            Start a trip, share one link, and let everyone check in on their own time.
          </p>
          <ButtonLink href="/plan" variant="inverse" size="lg" className="mt-10">
            Plan a trip
            <ArrowRight aria-hidden="true" className="size-4" />
          </ButtonLink>
        </div>
      </Container>
    </section>
  );
}
