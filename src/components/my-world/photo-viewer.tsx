"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import { useEffect } from "react";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { SampleLabel } from "@/components/ui/primitives";
import { LIBRARY } from "@/content/photos";
import { formatTripDates, getPlace, type SampleTrip } from "@/content/samples/passport";
import { cn } from "@/lib/cn";

/** Album gallery: previous/next buttons, arrow keys, thumbnails, Escape or the close button to exit. */
export function PhotoViewer({
  trip,
  index,
  onIndex,
  onClose,
}: {
  trip: SampleTrip | null;
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const count = trip?.photos.length ?? 0;

  useEffect(() => {
    if (!trip) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") onIndex((index + 1) % count);
      if (e.key === "ArrowLeft") onIndex((index - 1 + count) % count);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [trip, index, count, onIndex]);

  const item = trip?.photos[index];
  const photo = item ? LIBRARY[item.photo] : null;

  return (
    <Dialog open={trip !== null} onClose={onClose} label={trip ? `${trip.title} album` : "Album"} variant="fullscreen" className="backdrop:bg-midnight/95">
      {trip && item && photo ? (
        <div className="flex h-full w-full flex-col bg-midnight text-white">
          <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <p className="flex items-center gap-2 truncate font-display text-lg">
                {trip.title} <SampleLabel />
              </p>
              <p className="text-sm text-white/60">{formatTripDates(trip.start, trip.end)}</p>
            </div>
            <DialogClose onClose={onClose} label="Close album" />
          </div>

          <div className="relative min-h-0 flex-1">
            <Image key={photo.src} src={photo.src} alt={photo.alt} fill sizes="100vw" className="object-contain motion-safe:animate-[fade-up_0.3s_ease-out_both]" />
            {count > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => onIndex((index - 1 + count) % count)}
                  className="absolute top-1/2 left-3 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black/45 hover:bg-black/70"
                >
                  <ChevronLeft aria-hidden="true" className="size-6" />
                  <span className="sr-only">Previous photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => onIndex((index + 1) % count)}
                  className="absolute top-1/2 right-3 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black/45 hover:bg-black/70"
                >
                  <ChevronRight aria-hidden="true" className="size-6" />
                  <span className="sr-only">Next photo</span>
                </button>
              </>
            ) : null}
          </div>

          <div className="px-4 pt-3 pb-4 sm:px-6">
            <p aria-live="polite" className="text-center">
              <span className="font-display text-lg italic">{item.caption}</span>
              <span className="mt-1 block text-xs text-white/55">
                {getPlace(item.place).name} · Photo {index + 1} of {count} · Unsplash photo used as sample memory
              </span>
            </p>
            <div className="mt-3 flex justify-center gap-2 overflow-x-auto">
              {trip.photos.map((p, i) => (
                <button
                  key={p.photo}
                  type="button"
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => onIndex(i)}
                  className={cn("relative h-12 w-16 shrink-0 overflow-hidden rounded", i === index ? "ring-2 ring-peach" : "opacity-55 hover:opacity-100")}
                >
                  <Image src={LIBRARY[p.photo].src} alt="" fill sizes="64px" className="object-cover" />
                  <span className="sr-only">Show photo {i + 1}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
