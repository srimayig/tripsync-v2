"use client";

import { Bookmark, BookmarkCheck, Search, X } from "lucide-react";
import Image from "next/image";
import { useMemo, useState } from "react";
import { useStoredSet } from "@/components/preview/use-stored-set";
import { SampleLabel } from "@/components/ui/primitives";
import { LIBRARY } from "@/content/photos";
import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_TRIPS,
  filterCommunityTrips,
  formatSampleBudget,
  type CommunityCategory,
  type CommunityTrip,
} from "@/content/samples/community";
import { cn } from "@/lib/cn";
import { TripDetail } from "./trip-detail";

const nights = (n: number) => `${n} ${n === 1 ? "night" : "nights"}`;

export function CommunityHub() {
  const [category, setCategory] = useState<CommunityCategory | "all">("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [savedOnly, setSavedOnly] = useState(false);
  const saved = useStoredSet("community-saved");

  const results = useMemo(() => {
    const filtered = filterCommunityTrips(COMMUNITY_TRIPS, { category, query });
    return savedOnly ? filtered.filter((t) => saved.has(t.id)) : filtered;
  }, [category, query, savedOnly, saved]);
  const open = COMMUNITY_TRIPS.find((t) => t.id === openId) ?? null;
  // Unfiltered, the feed reads like a magazine: one featured story, then a
  // mixed-scale spread. Filtered or searched, it becomes an even results grid.
  const browsing = category === "all" && !query && !savedOnly;
  const cardProps = (t: CommunityTrip) => ({
    trip: t,
    saved: saved.has(t.id),
    onToggleSave: () => saved.toggle(t.id),
    onOpen: () => setOpenId(t.id),
  });

  return (
    <div>
      {/* Controls */}
      <div className="sticky top-16 z-20 -mx-5 border-b border-line bg-canvas/95 px-5 py-3 backdrop-blur sm:-mx-8 sm:px-8">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div role="group" aria-label="Filter by category" className="-mx-1 flex gap-3 overflow-x-auto px-1">
            {[{ id: "all" as const, label: "All" }, ...COMMUNITY_CATEGORIES].map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={category === c.id}
                onClick={() => setCategory(c.id)}
                className={cn(
                  "shrink-0 border-b-2 px-2 py-2 text-sm whitespace-nowrap transition-colors",
                  category === c.id ? "border-ink font-medium text-ink" : "border-transparent text-ink-muted hover:border-line hover:text-ink",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <label className="relative flex-1 xl:w-60 xl:flex-none">
              <span className="sr-only">Search sample trips</span>
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-faint" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search destinations or styles"
                className="h-10 w-full rounded-md border border-line bg-paper pr-3 pl-9 text-sm placeholder:text-ink-faint focus:border-brand focus:outline-none"
              />
            </label>
            <button
              type="button"
              aria-pressed={savedOnly}
              onClick={() => setSavedOnly((s) => !s)}
              className={cn(
                "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm",
                savedOnly ? "border-brand bg-brand-soft text-brand-deep" : "border-line bg-paper text-ink-muted hover:text-ink",
              )}
            >
              <BookmarkCheck aria-hidden="true" className="size-4" />
              Saved <span className="tabular-nums">({saved.ids.filter((id) => COMMUNITY_TRIPS.some((t) => t.id === id)).length})</span>
            </button>
          </div>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {results.length} sample {results.length === 1 ? "trip" : "trips"} shown
      </p>

      {/* Feed */}
      {results.length === 0 ? (
        <div className="mt-10 border-y border-line py-14 text-center">
          <p className="font-display text-2xl">No sample trips match.</p>
          <p className="mt-2 text-ink-muted">{savedOnly ? "You haven't saved any that match yet." : "Try another category or search."}</p>
          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setQuery("");
              setSavedOnly(false);
            }}
            className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-deep"
          >
            <X aria-hidden="true" className="size-4" /> Clear filters
          </button>
        </div>
      ) : browsing ? (
        <div className="mt-10 flex flex-col gap-14">
          <FeaturedStory {...cardProps(results[0])} />
          <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-6">
            {results.slice(1).map((t, i) => (
              <TripCard key={t.id} {...cardProps(t)} layout={SPREAD[i % SPREAD.length]} />
            ))}
          </ul>
        </div>
      ) : (
        <ul className="mt-8 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((t) => (
            <TripCard key={t.id} {...cardProps(t)} layout={RESULT} />
          ))}
        </ul>
      )}

      <TripDetail trip={open} onClose={() => setOpenId(null)} saved={open ? saved.has(open.id) : false} onToggleSave={() => open && saved.toggle(open.id)} />
    </div>
  );
}

type Layout = { span: string; aspect: string; overlay: boolean };

/** The mixed-scale spread under the featured story (6-column grid on large screens). */
const SPREAD: Layout[] = [
  { span: "sm:col-span-2 lg:col-span-4", aspect: "aspect-[16/10]", overlay: true },
  { span: "lg:col-span-2", aspect: "aspect-[3/4]", overlay: false },
  { span: "lg:col-span-2", aspect: "aspect-[4/5]", overlay: false },
  { span: "lg:col-span-2", aspect: "aspect-square", overlay: false },
  { span: "lg:col-span-2", aspect: "aspect-[4/5]", overlay: false },
  { span: "sm:col-span-2 lg:col-span-3", aspect: "aspect-[4/3]", overlay: true },
  { span: "sm:col-span-2 lg:col-span-3", aspect: "aspect-[4/3]", overlay: true },
];

const RESULT: Layout = { span: "", aspect: "aspect-[4/3]", overlay: false };

type CardProps = { trip: CommunityTrip; saved: boolean; onToggleSave: () => void; onOpen: () => void };

function SaveButton({ trip, saved, onToggleSave, className }: Omit<CardProps, "onOpen"> & { className?: string }) {
  return (
    <button
      type="button"
      onClick={onToggleSave}
      aria-pressed={saved}
      className={cn("z-10 inline-flex size-10 items-center justify-center rounded-full bg-paper/90 text-ink shadow-soft transition-colors hover:bg-white", className)}
    >
      {saved ? <BookmarkCheck aria-hidden="true" className="size-5 text-brand" /> : <Bookmark aria-hidden="true" className="size-5" />}
      <span className="sr-only">{saved ? `Remove ${trip.title} from saved` : `Save ${trip.title}`}</span>
    </button>
  );
}

/** The lead story: a large photograph beside an editorial headline. */
function FeaturedStory({ trip, saved, onToggleSave, onOpen }: CardProps) {
  const photo = LIBRARY[trip.cover];
  return (
    <article data-trip={trip.id} className="group grid gap-6 lg:grid-cols-12 lg:items-end lg:gap-10">
      <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-mist lg:col-span-7 lg:aspect-[5/4]">
        <Image
          src={photo.src}
          alt={photo.alt}
          fill
          preload
          sizes="(min-width: 1024px) 60vw, 100vw"
          className="object-cover transition-transform duration-1000 ease-out-soft motion-safe:group-hover:scale-[1.03]"
        />
        <div className="absolute top-3 left-3">
          <SampleLabel />
        </div>
        <SaveButton trip={trip} saved={saved} onToggleSave={onToggleSave} className="absolute top-3 right-3" />
      </div>
      <div className="lg:col-span-5 lg:pb-4">
        <p className="board text-brand">Featured · {trip.destination}</p>
        <h2 className="mt-3 font-cinema text-5xl leading-[0.98] text-balance sm:text-6xl">
          <button type="button" onClick={onOpen} className="text-left hover:text-brand-deep">
            {trip.title}
          </button>
        </h2>
        <p className="mt-5 max-w-md text-lg leading-relaxed text-ink-muted">{trip.summary}</p>
        <p className="mt-5 text-sm text-ink-faint">
          {nights(trip.nights)} · {trip.groupSize} travelers · {trip.style} · {formatSampleBudget(trip.sampleBudgetUsd)} per person (sample)
        </p>
        <button
          type="button"
          onClick={onOpen}
          className="mt-7 inline-flex items-center gap-2 border-b border-ink pb-1 text-sm font-medium hover:border-brand hover:text-brand-deep"
        >
          Read the trip<span className="sr-only">: {trip.title}</span>
        </button>
      </div>
    </article>
  );
}

function TripCard({ trip, saved, onToggleSave, onOpen, layout }: CardProps & { layout: Layout }) {
  const photo = LIBRARY[trip.cover];
  const wide = layout.span.includes("sm:col-span-2");
  const titleButton = (
    <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
      {trip.title}
    </button>
  );
  return (
    <li data-trip={trip.id} className={cn("group relative flex flex-col", layout.span)}>
      <div className={cn("relative overflow-hidden rounded-md bg-mist", layout.aspect)}>
        <Image
          src={photo.src}
          alt={photo.alt}
          fill
          sizes={wide ? "(min-width: 1024px) 60vw, 100vw" : "(min-width: 1024px) 30vw, (min-width: 640px) 50vw, 100vw"}
          className="object-cover transition-transform duration-700 ease-out-soft motion-safe:group-hover:scale-[1.04]"
        />
        {layout.overlay ? (
          <>
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-midnight/85 via-midnight/15 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 text-white sm:p-7">
              <p className="board text-peach">{trip.destination}</p>
              <h3 className="mt-2 max-w-lg font-display text-3xl leading-tight font-medium text-balance sm:text-4xl">{titleButton}</h3>
              <p className="mt-2 text-sm text-white/85">
                {nights(trip.nights)} · {trip.style} · {formatSampleBudget(trip.sampleBudgetUsd)} per person (sample)
              </p>
            </div>
          </>
        ) : null}
        <div className="absolute top-3 left-3">
          <SampleLabel />
        </div>
        <SaveButton trip={trip} saved={saved} onToggleSave={onToggleSave} className="absolute top-3 right-3" />
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-md ring-brand ring-offset-2 group-has-[button:focus-visible]:ring-2" />
      </div>
      {layout.overlay ? null : (
        <div className="mt-4">
          <p className="board text-ink-faint">{trip.destination}</p>
          <h3 className="mt-1.5 font-display text-2xl leading-tight font-medium text-balance group-hover:text-brand-deep">{titleButton}</h3>
          <p className="mt-2 line-clamp-2 text-sm text-ink-muted">{trip.summary}</p>
          <p className="mt-2 text-sm text-ink-faint">
            {nights(trip.nights)} · {trip.groupSize} travelers · {formatSampleBudget(trip.sampleBudgetUsd)} per person (sample)
          </p>
        </div>
      )}
    </li>
  );
}
