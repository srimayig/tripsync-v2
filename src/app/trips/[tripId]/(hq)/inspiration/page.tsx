import { Camera, ExternalLink, Globe, Lightbulb, Music2, Play } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddInspirationForm } from "@/components/inspiration/add-form";
import { ItemActions } from "@/components/inspiration/item-actions";
import { EmptyState } from "@/components/trip-hq/empty-state";
import { Alert } from "@/components/ui/form";
import { Eyebrow, Pill } from "@/components/ui/primitives";
import { PLATFORM_LABEL, type Platform } from "@/domain/inspiration/links";
import { cn } from "@/lib/cn";
import { requireUser } from "@/server/auth";
import { getInspiration } from "@/server/inspiration";
import { getLatestItinerary } from "@/server/planning/queries";
import { getRoster, getTripForMember } from "@/server/trips";

export const metadata: Metadata = { title: "Inspiration" };

export default function InspirationPage({ params }: PageProps<"/trips/[tripId]/inspiration">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-card bg-mist" />}>
      <Inspiration params={params} />
    </Suspense>
  );
}

// Text-only platform marks: no third-party logos, previews or thumbnails.
/** A colored band per source so the board scans like a mood board. */
const PLATFORM_STYLE: Record<Platform, string> = {
  tiktok: "bg-midnight text-white",
  instagram: "bg-peach text-ink",
  youtube: "bg-coral text-white",
  web: "bg-sky-soft text-sky-ink",
};

const PLATFORM_ICON: Record<Platform, typeof Globe> = { tiktok: Music2, instagram: Camera, youtube: Play, web: Globe };

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "link";
  }
}

async function Inspiration({ params }: Pick<PageProps<"/trips/[tripId]/inspiration">, "params">) {
  const { tripId } = await params;
  const user = await requireUser(`/trips/${tripId}/inspiration`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  const [items, roster, itinerary] = await Promise.all([getInspiration(trip.id, user.id), getRoster(trip.id), getLatestItinerary(trip.id)]);
  if (items === null) {
    return (
      <EmptyState
        icon={Lightbulb}
        title="The inspiration board isn’t set up yet"
        body="This feature needs a database update that hasn’t been applied to this environment."
        unlocks={["Share TikToks, Reels, videos and links with the group", "Mark what you’re into", "Use ideas in planning and proposals"]}
      />
    );
  }
  const name = (id: string) => {
    const r = roster.find((m) => m.userId === id);
    return r ? (r.isMe ? "You" : r.displayName) : "A former traveler";
  };

  return (
    <div className="flex flex-col gap-10">
      <section className="max-w-2xl">
        <Eyebrow>Inspiration</Eyebrow>
        <h2 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">Things we’d love to do</h2>
        <p className="mt-3 text-ink-muted">
          Drop in the TikToks, Reels, videos and links you’ve been saving. Mark what you’re into, choose ideas to inform
          the AI’s getaway suggestions, or propose adding one to the itinerary.
        </p>
      </section>

      <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
        <AddInspirationForm tripId={trip.id} />
        <section aria-label="Shared ideas" className="columns-1 gap-4 sm:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
          {items.length === 0 ? (
            <p className="text-sm text-ink-muted">Nothing here yet. Add the first idea.</p>
          ) : (
            items.map((i) => (
              <article key={i.id} className="overflow-hidden rounded-card border border-line bg-paper shadow-soft">
                <div className={cn("flex items-center gap-2 px-5 py-2.5", PLATFORM_STYLE[i.platform])}>
                  {(() => {
                    const Icon = PLATFORM_ICON[i.platform];
                    return <Icon aria-hidden="true" className="size-4" />;
                  })()}
                  <span className="board">{PLATFORM_LABEL[i.platform]}</span>
                </div>
                <div className="p-5">
                <div className="flex flex-wrap items-center gap-2">
                  {i.useInPlanning ? <Pill tone="success">Used in planning</Pill> : null}
                  <span className="text-xs text-ink-faint">Added by {name(i.addedBy)}</span>
                </div>
                <h3 className="mt-3 font-display text-xl font-medium">{i.title ?? i.place ?? `A ${PLATFORM_LABEL[i.platform]} link`}</h3>
                {i.place && i.title ? <p className="text-sm text-ink-muted">{i.place}</p> : null}
                {i.note ? <p className="mt-2 text-sm text-ink">{i.note}</p> : null}
                <a
                  href={i.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="mt-3 inline-flex items-center gap-1 text-sm text-brand hover:underline"
                >
                  Open on {hostOf(i.url)} <ExternalLink aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
                <p className="mt-1 text-xs text-ink-faint">Link contents not analyzed by TripSync.</p>
                <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
                  <ItemActions
                    tripId={trip.id}
                    itemId={i.id}
                    mine={i.addedBy === user.id}
                    meInterested={i.meInterested}
                    interested={i.interested}
                    useInPlanning={i.useInPlanning}
                  />
                  {itinerary ? (
                    <Link href={`/trips/${trip.id}/decisions/new?type=add&inspiration=${i.id}`} className="text-sm font-medium text-brand hover:underline">
                      Propose adding to the itinerary
                    </Link>
                  ) : null}
                </div>
                </div>
              </article>
            ))
          )}
          {items.some((i) => i.useInPlanning) ? (
            <Alert tone="info">
              Ideas marked “Used in planning” are shared with the AI planner (their text only, without links or who added
              them) the next time getaway options are explored.
            </Alert>
          ) : null}
        </section>
      </div>
    </div>
  );
}
