import type { Metadata } from "next";
import { Container } from "@/components/ui/primitives";
import { HERO_VIDEO, LOCAL_PHOTOS } from "@/content/credits";

export const metadata: Metadata = { title: "Credits" };

const link = "underline decoration-line underline-offset-4 hover:text-ink";

export default function CreditsPage() {
  return (
    <Container className="max-w-3xl py-14 md:py-20">
      <h1 className="font-display text-5xl font-medium tracking-tight">Credits</h1>
      <p className="mt-4 text-ink-muted">The footage, photos and map data used in TripSync, and who made them.</p>

      <h2 className="mt-12 font-display text-2xl font-medium">Homepage video</h2>
      <p className="mt-2 text-sm text-ink-muted">
        A silent montage of real travel footage from Pexels, used under the{" "}
        <a className={link} href={HERO_VIDEO.license.url}>
          {HERO_VIDEO.license.name}
        </a>
        . It shows examples of places to travel, not a specific trip.
      </p>
      <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
        {HERO_VIDEO.clips.map((c) => (
          <li key={c.url} className="flex flex-wrap justify-between gap-2 py-3">
            <span>{c.shows}</span>
            <a className={`${link} text-ink-muted`} href={c.url}>
              {c.creator} on Pexels
            </a>
          </li>
        ))}
      </ul>

      <h2 className="mt-12 font-display text-2xl font-medium">Photos</h2>
      <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
        {Object.values(LOCAL_PHOTOS).map((p) => (
          <li key={p.src} className="py-3">
            <p>{p.alt}</p>
            <p className="mt-1 text-ink-muted">
              Photo by {p.author},{" "}
              <a className={link} href={p.licenseUrl}>
                {p.license}
              </a>
              , via{" "}
              <a className={link} href={p.sourceUrl}>
                Wikimedia Commons
              </a>
              .
            </p>
          </li>
        ))}
        <li className="py-3">
          All other photos are from{" "}
          <a className={link} href="https://unsplash.com">
            Unsplash
          </a>
          , used under the{" "}
          <a className={link} href="https://unsplash.com/license">
            Unsplash License
          </a>
          .
        </li>
      </ul>

      <h2 className="mt-12 font-display text-2xl font-medium">Map</h2>
      <p className="mt-2 text-sm text-ink-muted">
        Country shapes from{" "}
        <a className={link} href="https://www.naturalearthdata.com/">
          Natural Earth
        </a>{" "}
        (public domain), packaged by world-atlas (ISC).
      </p>
    </Container>
  );
}
