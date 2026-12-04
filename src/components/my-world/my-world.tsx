"use client";

import { ArrowRight, Heart, HeartOff, Images, MapPin, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { useStoredSet } from "@/components/preview/use-stored-set";
import { SampleLabel } from "@/components/ui/primitives";
import { LIBRARY } from "@/content/photos";
import { getCommunityTrip } from "@/content/samples/community";
import {
  COUNTRIES,
  SAMPLE_TRIPS,
  SAMPLE_WISHLIST,
  formatTripDates,
  getPlace,
  passportStamps,
  passportStats,
  resolveSelection,
  visitedCountries,
  wishlistCountries,
  type SampleTrip,
  type Selection,
} from "@/content/samples/passport";
import { BrandMark } from "@/components/layout/logo";
import { cn } from "@/lib/cn";
import { PhotoViewer } from "./photo-viewer";
import { PassportStamp } from "./stamp";
import { WorldMap } from "./world-map";

const ALL_WISHLIST_IDS = SAMPLE_WISHLIST.map((w) => w.place);
const STATS = passportStats(SAMPLE_TRIPS);
const STAMPS = passportStamps(SAMPLE_TRIPS);
const VISITED = visitedCountries(SAMPLE_TRIPS);
const VISITED_PLACES = [...new Set(SAMPLE_TRIPS.flatMap((t) => t.places))].map(getPlace);

export function MyWorld() {
  const [selection, setSelection] = useState<Selection>(null);
  const [album, setAlbum] = useState<{ tripId: string; index: number } | null>(null);
  const wishlistStore = useStoredSet("my-world-wishlist", ALL_WISHLIST_IDS);
  const mapRef = useRef<HTMLDivElement>(null);

  const savedWishlist = useMemo(() => SAMPLE_WISHLIST.filter((w) => wishlistStore.has(w.place)), [wishlistStore]);
  const wishlistCountrySet = useMemo(() => wishlistCountries(savedWishlist, SAMPLE_TRIPS), [savedWishlist]);
  const markers = useMemo(
    () => [
      ...VISITED_PLACES.map((place) => ({ place, status: "visited" as const })),
      ...savedWishlist.map((w) => ({ place: getPlace(w.place), status: "wishlist" as const })),
    ],
    [savedWishlist],
  );
  const resolved = resolveSelection(selection, SAMPLE_TRIPS, savedWishlist);
  const openTrip = album ? (SAMPLE_TRIPS.find((t) => t.id === album.tripId) ?? null) : null;

  const openAlbum = (trip: SampleTrip, placeId?: string) => {
    const at = placeId ? trip.photos.findIndex((p) => p.place === placeId) : 0;
    setAlbum({ tripId: trip.id, index: Math.max(0, at) });
  };
  const showOnMap = (s: Selection) => {
    setSelection(s);
    mapRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  const setIndex = useCallback((index: number) => setAlbum((a) => (a ? { ...a, index } : a)), []);

  return (
    <>
      {/* Map + selection */}
      <section ref={mapRef} aria-labelledby="map-heading" className="scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="map-heading" className="sr-only">
            Map
          </h2>
        </div>
        <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr]">
          <div>
            <WorldMap visited={VISITED} wishlist={wishlistCountrySet} places={markers} selection={selection} onSelect={setSelection} />
            <p className="mt-2 text-xs text-ink-faint">Select a country or pin. Map data: Natural Earth (public domain), drawn in your browser.</p>
          </div>
          <SelectionPanel
            resolved={resolved}
            onOpenAlbum={openAlbum}
            onClear={() => setSelection(null)}
          />
        </div>

        {/* Accessible list alternative to the map */}
        <details className="group mt-5 rounded-lg border border-line bg-paper">
          <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium marker:hidden">
            <span className="inline-flex items-center gap-2">
              <MapPin aria-hidden="true" className="size-4 text-brand" />
              Browse destinations as a list
              <span aria-hidden="true" className="text-ink-faint transition-transform group-open:rotate-90">›</span>
            </span>
          </summary>
          <div className="grid gap-6 border-t border-line px-4 py-4 sm:grid-cols-2">
            <DestinationList
              title="Visited"
              items={VISITED_PLACES.map((p) => ({ id: p.id, label: p.name, sub: COUNTRIES[p.country] }))}
              selected={selection?.kind === "place" ? selection.id : null}
              onSelect={(id) => setSelection({ kind: "place", id })}
            />
            <DestinationList
              title="Wishlist"
              items={savedWishlist.map((w) => ({ id: w.place, label: getPlace(w.place).name, sub: COUNTRIES[getPlace(w.place).country] }))}
              selected={selection?.kind === "place" ? selection.id : null}
              onSelect={(id) => setSelection({ kind: "place", id })}
              empty="No wishlist destinations saved."
            />
          </div>
        </details>
      </section>

      {/* Passport: an open booklet. Navy cover, paper pages, a spine. */}
      <section aria-labelledby="passport-heading" className="mt-20 md:mt-28">
        <div className="rounded-xl bg-midnight p-2 shadow-lift sm:p-3">
          <div className="relative grid overflow-hidden rounded-lg lg:grid-cols-[0.85fr_1.4fr]">
            {/* Identity page */}
            <div className="paper-grain relative flex flex-col bg-paper p-7 sm:p-10">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="board text-ink-faint">Passport · Sample traveler</p>
                  <h2 id="passport-heading" className="mt-2 font-cinema text-5xl leading-none">
                    Travel <em className="text-brand">passport</em>
                  </h2>
                </div>
                <BrandMark className="size-10 shrink-0 opacity-80" />
              </div>
              <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-line pt-6">
                {[
                  ["Countries", STATS.countries],
                  ["Places", STATS.places],
                  ["Trips", STATS.trips],
                  ["Companions", STATS.companions],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="board text-ink-faint">{label}</dt>
                    <dd className="mt-1 font-cinema text-5xl leading-none text-ink tabular-nums">{String(value).padStart(2, "0")}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-5 text-xs text-ink-faint">Counted from the sample trips on this page.</p>
              {/* Machine-readable-zone flourish; decorative. */}
              <p aria-hidden="true" className="mt-auto truncate pt-8 font-mono text-[0.7rem] tracking-[0.2em] text-ink-faint/70">
                P&lt;TRIPSYNC&lt;&lt;SAMPLE&lt;TRAVELER&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;
              </p>
            </div>
            {/* Spine */}
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-[37.8%] hidden w-6 -translate-x-1/2 bg-gradient-to-r from-transparent via-ink/10 to-transparent lg:block" />
            {/* Stamp page */}
            <div className="paper-grain border-t border-line bg-canvas p-7 sm:p-10 lg:border-t-0 lg:border-l">
              <p className="board text-ink-faint">Stamps · select one to open its photos</p>
              <ul className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-7 sm:justify-start">
                {STAMPS.map((s, i) => {
                  const trip = SAMPLE_TRIPS.find((t) => t.id === s.tripId)!;
                  return (
                    <li key={s.id} className={i % 2 === 1 ? "sm:mt-6" : undefined}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelection({ kind: "place", id: s.place.id });
                          openAlbum(trip, s.place.id);
                        }}
                        className="group rounded-full focus-visible:outline-offset-4"
                      >
                        <PassportStamp stamp={s} index={i} className="motion-safe:group-hover:scale-105 motion-safe:group-hover:rotate-0" />
                        <span className="sr-only">
                          {s.place.name}, {formatTripDates(trip.start, trip.end)}. Open the {trip.title} album.
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Memories: a scrapbook of mixed sizes. */}
      <section aria-labelledby="memories-heading" className="mt-20 md:mt-28">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="memories-heading" className="font-cinema text-5xl leading-none sm:text-6xl">
            Your travel <em className="text-brand">memories</em>
          </h2>
          <p className="max-w-sm text-sm text-ink-muted">Sample albums with Unsplash photos. Real trips would collect your group&rsquo;s own photos.</p>
        </div>
        <ul className="mt-10 grid items-start gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-12">
          {SAMPLE_TRIPS.map((trip, i) => {
            const layout = SCRAPBOOK[i % SCRAPBOOK.length];
            return (
              <li key={trip.id} className={layout.span}>
                <AlbumCard
                  trip={trip}
                  tilt={i % 2 === 0 ? "-rotate-1" : "rotate-1"}
                  aspect={layout.aspect}
                  large={layout.large}
                  onOpen={() => openAlbum(trip)}
                  onShowOnMap={() => showOnMap({ kind: "place", id: trip.places[0] })}
                />
              </li>
            );
          })}
        </ul>
      </section>

      {/* Wishlist: postcards from places not visited yet. */}
      <section aria-labelledby="wishlist-heading" className="mt-20 md:mt-28">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="wishlist-heading" className="font-cinema text-5xl leading-none sm:text-6xl">
            Places you want to <em className="text-brand">visit</em>
          </h2>
          <button type="button" onClick={wishlistStore.reset} className="text-sm text-ink-muted underline decoration-line underline-offset-4 hover:text-ink">
            Reset sample wishlist
          </button>
        </div>
        <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
          {SAMPLE_WISHLIST.map((w, i) => {
            const place = getPlace(w.place);
            const saved = wishlistStore.has(w.place);
            return (
              <li key={w.place} className={cn("transition-opacity", !saved && "opacity-60", i % 2 === 1 && "lg:mt-8")}>
                <div className={cn("bg-paper p-2 pb-3 shadow-soft", i % 2 === 0 ? "rotate-[0.6deg]" : "-rotate-[0.6deg]")}>
                  <div className="relative aspect-[4/5] overflow-hidden">
                    <Image src={LIBRARY[w.photo].src} alt={LIBRARY[w.photo].alt} fill sizes="(min-width: 1024px) 20vw, 50vw" className={cn("object-cover", !saved && "grayscale")} />
                    <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-midnight/70 to-transparent" />
                    <p className="absolute right-3 bottom-3 left-3 font-cinema text-3xl leading-none text-white italic">{place.name}</p>
                  </div>
                  <div className="mt-2 px-1">
                    <span className="board text-ink-faint">{COUNTRIES[place.country]}</span>
                    <span className="-mx-2 mt-1 flex items-center justify-between gap-1">
                      {saved ? (
                        <button type="button" onClick={() => showOnMap({ kind: "place", id: w.place })} className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-mist hover:text-ink">
                          On map
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => wishlistStore.toggle(w.place)}
                        aria-pressed={saved}
                        className={cn("inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm", saved ? "text-coral-ink hover:bg-coral-soft" : "text-brand hover:bg-brand-soft")}
                      >
                        {saved ? <HeartOff aria-hidden="true" className="size-4" /> : <Heart aria-hidden="true" className="size-4" />}
                        {saved ? "Remove" : "Save"}
                        <span className="sr-only"> {place.name}</span>
                      </button>
                    </span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <PhotoViewer trip={openTrip} index={album?.index ?? 0} onIndex={setIndex} onClose={() => setAlbum(null)} />
    </>
  );
}

function SelectionPanel({
  resolved,
  onOpenAlbum,
  onClear,
}: {
  resolved: ReturnType<typeof resolveSelection>;
  onOpenAlbum: (trip: SampleTrip, placeId?: string) => void;
  onClear: () => void;
}) {
  if (!resolved) {
    return (
      <div className="flex flex-col justify-center rounded-card border border-dashed border-line p-6 text-center">
        <MapPin aria-hidden="true" className="mx-auto size-8 text-brand" />
        <p className="mt-3 font-display text-xl">Pick a place</p>
        <p className="mt-1 text-sm text-ink-muted">
          Lavender countries were visited, peach ones are on the wishlist. Try Japan.
        </p>
      </div>
    );
  }
  return (
    <div aria-live="polite" className="flex flex-col rounded-card border border-line bg-paper p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="board text-ink-faint">{resolved.title === resolved.countryName ? "Country" : resolved.countryName}</p>
          <p className="font-display text-3xl font-medium">{resolved.title}</p>
        </div>
        <button type="button" onClick={onClear} className="text-sm text-ink-muted hover:text-ink">
          Clear
        </button>
      </div>

      {resolved.trips.length > 0 ? (
        <ul className="mt-4 space-y-3">
          {resolved.trips.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => onOpenAlbum(t)} className="group flex w-full items-center gap-3 rounded-lg p-1.5 text-left hover:bg-mist">
                <span className="relative size-16 shrink-0 overflow-hidden rounded-md">
                  <Image src={LIBRARY[t.cover].src} alt="" fill sizes="64px" className="object-cover" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{t.title}</span>
                  <span className="block text-sm text-ink-muted">{formatTripDates(t.start, t.end)}</span>
                  <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-brand">
                    <Images aria-hidden="true" className="size-3.5" /> Open {t.photos.length} memories
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {resolved.wishlist.map((w) => {
        const community = w.communityTripId ? getCommunityTrip(w.communityTripId) : null;
        return (
          <div key={w.place} className="mt-4 overflow-hidden rounded-lg border border-peach-deep/50">
            <div className="relative aspect-[16/9]">
              <Image src={LIBRARY[w.photo].src} alt={LIBRARY[w.photo].alt} fill sizes="(min-width: 1024px) 25vw, 100vw" className="object-cover" />
            </div>
            <div className="bg-peach/30 p-4">
              <p className="board flex items-center gap-1.5 text-ink">
                <Sparkles aria-hidden="true" className="size-3.5" /> Saved inspiration
              </p>
              <p className="mt-1.5 text-sm">{w.saved}</p>
              {community ? (
                <Link href={`/plan?from=${community.id}`} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-deep">
                  Plan it with friends <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              ) : null}
            </div>
          </div>
        );
      })}

      {resolved.trips.length === 0 && resolved.wishlist.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">Nothing saved here.</p>
      ) : null}
    </div>
  );
}

function DestinationList({
  title,
  items,
  selected,
  onSelect,
  empty,
}: {
  title: string;
  items: { id: string; label: string; sub: string }[];
  selected: string | null;
  onSelect: (id: string) => void;
  empty?: string;
}) {
  return (
    <div>
      <h3 className="board text-ink-faint">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">{empty}</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {items.map((i) => (
            <li key={i.id}>
              <button
                type="button"
                aria-pressed={selected === i.id}
                onClick={() => onSelect(i.id)}
                className="flex w-full items-baseline justify-between rounded-md px-2 py-1.5 text-left text-sm hover:bg-mist aria-pressed:bg-brand-soft aria-pressed:text-brand-deep"
              >
                <span className="font-medium">{i.label}</span>
                <span className="text-xs text-ink-faint">{i.sub}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Scrapbook layout on large screens (12 columns): big, small, then three across. */
const SCRAPBOOK: { span: string; aspect: string; large: boolean }[] = [
  { span: "lg:col-span-7", aspect: "aspect-[16/10]", large: true },
  { span: "lg:col-span-5 lg:mt-16", aspect: "aspect-[4/5]", large: false },
  { span: "lg:col-span-4", aspect: "aspect-square", large: false },
  { span: "lg:col-span-4 lg:mt-10", aspect: "aspect-[4/5]", large: false },
  { span: "lg:col-span-4", aspect: "aspect-[4/3]", large: false },
  { span: "sm:col-span-2 lg:col-span-8 lg:col-start-3", aspect: "aspect-[2/1]", large: true },
];

function AlbumCard({
  trip,
  tilt,
  aspect,
  large,
  onOpen,
  onShowOnMap,
}: {
  trip: SampleTrip;
  tilt: string;
  aspect: string;
  large: boolean;
  onOpen: () => void;
  onShowOnMap: () => void;
}) {
  const photo = LIBRARY[trip.cover];
  return (
    <article className="group">
      <div className={cn("relative bg-paper p-3 pb-4 shadow-soft transition-transform duration-500 ease-out-soft motion-safe:group-hover:rotate-0 motion-safe:group-hover:-translate-y-1", tilt)}>
        {/* Tape */}
        <span aria-hidden="true" className="absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 rotate-2 bg-peach/70 shadow-sm" />
        <button type="button" onClick={onOpen} className={cn("relative block w-full overflow-hidden bg-mist", aspect)}>
          <Image src={photo.src} alt={photo.alt} fill sizes={large ? "(min-width: 1024px) 60vw, 100vw" : "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"} className="object-cover" />
          <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-sm bg-midnight/80 px-2 py-1 text-xs text-white">
            <Images aria-hidden="true" className="size-3.5" /> {trip.photos.length}
          </span>
          <span className="sr-only">Open the {trip.title} album</span>
        </button>
        <div className="mt-3 flex items-start justify-between gap-2 px-1">
          <div className="min-w-0">
            <h3 className={cn("font-display leading-tight font-medium", large ? "text-2xl sm:text-3xl" : "text-xl")}>{trip.title}</h3>
            <p className="mt-0.5 text-sm text-ink-muted">
              {trip.places.map((p) => getPlace(p).name).join(" · ")} · {formatTripDates(trip.start, trip.end)}
            </p>
          </div>
          <SampleLabel className="shrink-0" />
        </div>
        <p className="mt-2 px-1 font-cinema text-lg leading-snug text-ink-muted italic">{trip.note}</p>
        <div className="mt-3 flex items-center justify-between px-1">
          <p className="text-xs text-ink-faint">With {trip.companions.join(", ")}</p>
          <button type="button" onClick={onShowOnMap} className="text-xs font-medium text-brand hover:text-brand-deep">
            On map
          </button>
        </div>
      </div>
    </article>
  );
}
