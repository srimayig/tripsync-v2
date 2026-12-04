"use client";

import { ArrowRight, Bookmark, BookmarkCheck, CalendarDays, Lightbulb, Users, Wallet } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { SampleLabel } from "@/components/ui/primitives";
import { LIBRARY } from "@/content/photos";
import { COMMUNITY_CATEGORIES, formatSampleBudget, type CommunityTrip } from "@/content/samples/community";
import { cn } from "@/lib/cn";

export function TripDetail({
  trip,
  onClose,
  saved,
  onToggleSave,
}: {
  trip: CommunityTrip | null;
  onClose: () => void;
  saved: boolean;
  onToggleSave: () => void;
}) {
  return (
    <Dialog open={trip !== null} onClose={onClose} label={trip ? `Sample trip: ${trip.title}` : "Sample trip"} variant="drawer">
      {trip ? <Detail key={trip.id} trip={trip} onClose={onClose} saved={saved} onToggleSave={onToggleSave} /> : null}
    </Dialog>
  );
}

function Detail({ trip, onClose, saved, onToggleSave }: { trip: CommunityTrip; onClose: () => void; saved: boolean; onToggleSave: () => void }) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const photo = LIBRARY[trip.photos[photoIndex] ?? trip.cover];
  const categories = COMMUNITY_CATEGORIES.filter((c) => trip.categories.includes(c.id));

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-canvas motion-safe:animate-[fade-up_0.35s_var(--ease-out-soft)_both]">
      <div className="relative aspect-[4/3] shrink-0 bg-mist sm:aspect-[16/11]">
        <Image src={photo.src} alt={photo.alt} fill sizes="(min-width: 640px) 36rem, 100vw" className="object-cover" />
        <div className="absolute top-4 left-4">
          <SampleLabel>Sample trip</SampleLabel>
        </div>
        <DialogClose onClose={onClose} className="absolute top-3 right-3" />
      </div>
      {trip.photos.length > 1 ? (
        <div role="group" aria-label="Photos" className="flex gap-2 overflow-x-auto px-5 pt-3 sm:px-7">
          {trip.photos.map((key, i) => (
            <button
              key={key}
              type="button"
              aria-pressed={i === photoIndex}
              onClick={() => setPhotoIndex(i)}
              className={cn("relative h-14 w-20 shrink-0 overflow-hidden rounded-md ring-offset-2 ring-offset-canvas", i === photoIndex ? "ring-2 ring-brand" : "opacity-70 hover:opacity-100")}
            >
              <Image src={LIBRARY[key].src} alt="" fill sizes="80px" className="object-cover" />
              <span className="sr-only">
                Photo {i + 1}: {LIBRARY[key].alt}
              </span>
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex-1 px-5 py-6 sm:px-7">
        <p className="board text-brand">{trip.destination}</p>
        <h2 className="mt-2 font-display text-3xl leading-tight font-medium text-balance">{trip.title}</h2>
        <p className="mt-3 leading-relaxed text-ink-muted">{trip.summary}</p>

        <dl className="mt-6 grid grid-cols-3 divide-x divide-line rounded-lg border border-line bg-paper text-sm">
          <div className="p-3">
            <dt className="flex items-center gap-1.5 text-ink-faint">
              <CalendarDays aria-hidden="true" className="size-3.5" /> Length
            </dt>
            <dd className="mt-1 font-medium">
              {trip.nights} {trip.nights === 1 ? "night" : "nights"}
            </dd>
          </div>
          <div className="p-3">
            <dt className="flex items-center gap-1.5 text-ink-faint">
              <Users aria-hidden="true" className="size-3.5" /> Group
            </dt>
            <dd className="mt-1 font-medium">{trip.groupSize} travelers</dd>
          </div>
          <div className="p-3">
            <dt className="flex items-center gap-1.5 text-ink-faint">
              <Wallet aria-hidden="true" className="size-3.5" /> Per person
            </dt>
            <dd className="mt-1 font-medium">{formatSampleBudget(trip.sampleBudgetUsd)}</dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-ink-faint">Illustrative sample range, not a price quote. Your group&rsquo;s plan gets its own estimates.</p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {categories.map((c) => (
            <span key={c.id} className="rounded-sm bg-mist px-2 py-0.5 text-xs text-ink-muted">
              {c.label}
            </span>
          ))}
          <span className="rounded-sm bg-mist px-2 py-0.5 text-xs text-ink-muted">{trip.style}</span>
        </div>

        <h3 className="mt-8 font-display text-xl font-medium">Itinerary highlights</h3>
        <ol className="mt-3 border-l-2 border-brand-soft">
          {trip.highlights.map((h) => (
            <li key={h.day} className="relative pb-5 pl-5 last:pb-0">
              <span aria-hidden="true" className="absolute top-1.5 -left-[5px] size-2 rounded-full bg-brand" />
              <p className="board text-ink-faint">{h.day}</p>
              <p className="mt-0.5 font-medium">{h.title}</p>
              <p className="mt-0.5 text-sm text-ink-muted">{h.detail}</p>
            </li>
          ))}
        </ol>

        <h3 className="mt-8 font-display text-xl font-medium">Traveler tips</h3>
        <ul className="mt-3 space-y-2.5">
          {trip.tips.map((tip) => (
            <li key={tip} className="flex gap-2.5 text-sm leading-relaxed">
              <Lightbulb aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-ink" />
              {tip}
            </li>
          ))}
        </ul>

        <div className="mt-8 flex items-center gap-3 border-t border-line pt-5">
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand-deep">
            {trip.contributor.initials}
          </span>
          <p className="text-sm text-ink-muted">
            Shared by <span className="font-medium text-ink">{trip.contributor.name}</span>, a fictional sample traveler
            {trip.contributor.campus ? ` in the ${trip.contributor.campus} community preview` : ""}. Photos from Unsplash.
          </p>
        </div>
      </div>

      <div className="sticky bottom-0 flex flex-col gap-2 border-t border-line bg-paper px-5 py-4 sm:flex-row sm:items-center sm:px-7">
        <Link
          href={`/plan?from=${encodeURIComponent(trip.id)}`}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-medium text-white hover:bg-brand-deep"
        >
          Make it yours <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
        <button
          type="button"
          onClick={onToggleSave}
          aria-pressed={saved}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-line px-5 text-sm font-medium hover:border-brand/40"
        >
          {saved ? <BookmarkCheck aria-hidden="true" className="size-4 text-brand" /> : <Bookmark aria-hidden="true" className="size-4" />}
          {saved ? "Saved" : "Save idea"}
        </button>
      </div>
    </div>
  );
}
