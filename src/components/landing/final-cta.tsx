import Image from "next/image";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/primitives";
import { PHOTOS } from "@/content/photos";

export function FinalCta() {
  return (
    <section className="pb-20 md:pb-28">
      <Container>
        <div className="relative isolate overflow-hidden rounded-[2rem] px-6 py-20 text-center sm:px-12 md:py-28">
          <Image
            src={PHOTOS.tent.src}
            alt=""
            fill
            sizes="(min-width: 1152px) 1100px, 100vw"
            className="-z-20 object-cover"
          />
          <div className="absolute inset-0 -z-10 bg-forest-deep/70" aria-hidden="true" />
          <h2 className="mx-auto max-w-2xl font-display text-4xl leading-tight font-medium tracking-tight text-balance text-ivory sm:text-5xl">
            Your next weekend away starts with a five-minute check-in.
          </h2>
          <ButtonLink href="/plan" variant="inverse" size="lg" className="mt-10">
            Start planning
            <span aria-hidden="true">→</span>
          </ButtonLink>
        </div>
      </Container>
    </section>
  );
}
