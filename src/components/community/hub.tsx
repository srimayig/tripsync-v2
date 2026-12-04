"use client";

import { Bookmark, BookmarkCheck, CalendarDays, Search, Users, X } from "lucide-react";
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

  return (
    <div>
      {/* Controls */}
      <div className="sticky top-16 z-20 -mx-5 border-b border-line bg-canvas/95 px-5 py-4 backdrop-blur sm:-mx-8 sm:px-8">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div role="group" aria-label="Filter by category" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:pb-0">
            {[{ id: "all" as const, label: "All" }, ...COMMUNITY_CATEGORIES].map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={category === c.id}
                onClick={() => setCategory(c.id)}
                className={cn(
                  "shrink-0 rounded-md border px-3 py-1.5 text-sm whitespace-nowrap transition-colors",
                  category === c.id ? "border-midnight bg-midnight text-white" : "border-line bg-paper text-ink-muted hover:border-brand/40 hover:text-ink",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <label className="relative flex-1 lg:w-64 lg:flex-none">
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
        <div className="mt-10 rounded-card border border-dashed border-line p-10 text-center">
          <p className="font-display text-2xl">No sample trips match.</p>
          <p className="mt-2 text-ink-muted">{savedOnly ? "You haven't saved any that match these filters yet." : "Try another category or search."}</p>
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
      ) : (
        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((t, i) => (
            <TripCard key={t.id} trip={t} feature={i === 0 && category === "all" && !query && !savedOnly} saved={saved.has(t.id)} onToggleSave={() => saved.toggle(t.id)} onOpen={() => setOpenId(t.id)} />
          ))}
        </ul>
      )}

      <TripDetail trip={open} onClose={() => setOpenId(null)} saved={open ? saved.has(open.id) : false} onToggleSave={() => open && saved.toggle(open.id)} />
    </div>
  );
}

function TripCard({
  trip,
  feature,
  saved,
  onToggleSave,
  onOpen,
}: {
  trip: CommunityTrip;
  feature: boolean;
  saved: boolean;
  onToggleSave: () => void;
  onOpen: () => void;
}) {
  const photo = LIBRARY[trip.cover];
  return (
    <li className={cn("group relative flex flex-col", feature && "sm:col-span-2")}>
      <div className={cn("relative overflow-hidden rounded-card bg-mist", feature ? "aspect-[16/10] sm:aspect-[2/1]" : "aspect-[4/5]")}>
        <Image
          src={photo.src}
          alt={photo.alt}
          fill
          sizes={feature ? "(min-width: 1024px) 66vw, 100vw" : "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"}
          className="object-cover transition-transform duration-700 ease-out-soft motion-safe:group-hover:scale-[1.04]"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-midnight/85 via-midnight/10 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-5 text-white">
          <p className="board text-sky">{trip.destination}</p>
          <h3 className={cn("mt-1.5 font-display leading-tight font-medium text-balance", feature ? "text-3xl sm:text-4xl" : "text-2xl")}>
            {/* The whole card opens the detail; the button stays the accessible name. */}
            <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
              {trip.title}
            </button>
          </h3>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/80">
            <span className="inline-flex items-center gap-1">
              <CalendarDays aria-hidden="true" className="size-3.5" /> {nights(trip.nights)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users aria-hidden="true" className="size-3.5" /> {trip.groupSize} travelers
            </span>
            <span>{trip.style}</span>
          </p>
        </div>
        <div className="absolute top-3 left-3">
          <SampleLabel />
        </div>
        <button
          type="button"
          onClick={onToggleSave}
          aria-pressed={saved}
          className="absolute top-3 right-3 z-10 inline-flex size-10 items-center justify-center rounded-full bg-paper/90 text-ink shadow-soft transition-colors hover:bg-white"
        >
          {saved ? <BookmarkCheck aria-hidden="true" className="size-5 text-brand" /> : <Bookmark aria-hidden="true" className="size-5" />}
          <span className="sr-only">{saved ? `Remove ${trip.title} from saved` : `Save ${trip.title}`}</span>
        </button>
        {/* Visible focus ring for the card-wide button */}
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-card ring-brand ring-offset-2 group-has-[button:focus-visible]:ring-2" />
      </div>
      <div className="mt-3 flex items-start justify-between gap-3 px-1 text-sm">
        <p className="line-clamp-2 text-ink-muted">{trip.summary}</p>
        <p className="shrink-0 text-right">
          <span className="block font-medium text-ink">{formatSampleBudget(trip.sampleBudgetUsd)}</span>
          <span className="text-xs text-ink-faint">sample pp</span>
        </p>
      </div>
    </li>
  );
}
