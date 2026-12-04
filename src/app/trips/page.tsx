import { ArrowRight, BellDot, Compass, MapPin, Plus, Vote } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Container, Pill, SampleLabel } from "@/components/ui/primitives";
import { LIBRARY } from "@/content/photos";
import { COMMUNITY_TRIPS } from "@/content/samples/community";
import { memberLandingPath } from "@/domain/trip/stage";
import { requireUser } from "@/server/auth";
import { countAwaitingMyResponse } from "@/server/collaboration/queries";
import { listMyTrips, type MyTrip } from "@/server/trips";

export const metadata: Metadata = { title: "My Trips" };

const STATUS_LABEL: Record<MyTrip["status"], string> = {
  gathering: "Gathering the group",
  planning: "Planning",
  booked: "Booked",
  completed: "Completed",
  cancelled: "Cancelled",
};

export default function TripsPage() {
  return (
    <>
      <section className="border-b border-line bg-paper">
        <Container className="flex flex-col justify-between gap-6 py-12 sm:flex-row sm:items-end md:py-16">
          <div>
            <p className="board text-brand">My Trips</p>
            <h1 className="mt-3 font-display text-5xl font-medium tracking-tight sm:text-6xl">
              Where to <em className="font-normal text-brand italic">next?</em>
            </h1>
          </div>
          <ButtonLink href="/plan" size="lg">
            <Plus aria-hidden="true" className="size-4" />
            Plan a trip
          </ButtonLink>
        </Container>
      </section>
      <Container className="py-12">
        <Suspense fallback={<DashboardSkeleton />}>
          <Dashboard />
        </Suspense>
        <Inspiration />
      </Container>
    </>
  );
}

async function Dashboard() {
  const user = await requireUser("/trips");
  const trips = await listMyTrips(user.id);

  if (trips.length === 0) {
    return (
      <div className="grid overflow-hidden rounded-card border border-line bg-paper md:grid-cols-[1fr_1fr]">
        <div className="relative min-h-56">
          <Image src={LIBRARY.friendsSunset.src} alt={LIBRARY.friendsSunset.alt} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
        </div>
        <div className="flex flex-col justify-center p-8 sm:p-12">
          <h2 className="font-display text-3xl font-medium">No trips yet</h2>
          <p className="mt-3 max-w-sm text-ink-muted">
            Start one and share the invite link with your friends, or open an invite link someone sent you.
          </p>
          <ButtonLink href="/plan" size="lg" className="mt-8 self-start">
            Plan your first trip
          </ButtonLink>
        </div>
      </div>
    );
  }

  const active = trips.filter((t) => t.status !== "completed" && t.status !== "cancelled");
  const past = trips.filter((t) => t.status === "completed" || t.status === "cancelled");
  const awaiting = await Promise.all(active.map((t) => countAwaitingMyResponse(t.id, user.id).catch(() => 0)));
  const attention = active.flatMap((t, i) => {
    const items: { key: string; trip: MyTrip; label: string; href: string; icon: typeof BellDot }[] = [];
    if (t.myCheckin !== "submitted") {
      items.push({
        key: `${t.id}:checkin`,
        trip: t,
        label: t.myCheckin === "draft" ? "Finish your check-in" : "Complete your check-in",
        href: `/trips/${t.id}/check-in`,
        icon: BellDot,
      });
    }
    if (awaiting[i] > 0) {
      items.push({
        key: `${t.id}:decisions`,
        trip: t,
        label: `${awaiting[i]} ${awaiting[i] === 1 ? "proposal needs" : "proposals need"} your response`,
        href: `/trips/${t.id}/decisions`,
        icon: Vote,
      });
    }
    return items;
  });

  return (
    <div className="space-y-14">
      {attention.length > 0 ? (
        <section aria-labelledby="attention-heading">
          <h2 id="attention-heading" className="board text-ink-faint">
            Needs you
          </h2>
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {attention.map((a) => {
              const Icon = a.icon;
              return (
                <li key={a.key}>
                  <Link href={a.href} className="group flex items-center gap-4 rounded-lg border border-brand/25 bg-brand-soft/50 p-4 transition-colors hover:border-brand/50 hover:bg-brand-soft">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white">
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink">{a.label}</span>
                      <span className="block truncate text-sm text-ink-muted">{a.trip.name}</span>
                    </span>
                    <ArrowRight aria-hidden="true" className="size-5 text-brand transition-transform motion-safe:group-hover:translate-x-1" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="active-heading">
        <h2 id="active-heading" className="board text-ink-faint">
          {active.length > 0 ? `Your trips · ${active.length}` : "Your trips"}
        </h2>
        {active.length > 0 ? (
          <ul className="mt-4 grid gap-5 lg:grid-cols-2">
            {active.map((t) => (
              <li key={t.id}>
                <BoardingPass trip={t} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-ink-muted">No active trips. Time to plan the next one.</p>
        )}
      </section>

      {past.length > 0 ? (
        <section aria-labelledby="past-heading">
          <h2 id="past-heading" className="board text-ink-faint">
            Previous trips
          </h2>
          <ul className="mt-4 grid gap-5 lg:grid-cols-2">
            {past.map((t) => (
              <li key={t.id}>
                <BoardingPass trip={t} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** A trip as a boarding pass: main ticket and a perforated stub. Only real trip data. */
function BoardingPass({ trip }: { trip: MyTrip }) {
  const destination = trip.destinationMode === "known" && trip.destination ? trip.destination : null;
  return (
    <Link
      href={memberLandingPath(trip.id, trip.myCheckin)}
      className="group grid grid-cols-[1fr_auto] overflow-hidden rounded-card border border-line bg-paper shadow-soft transition-all duration-300 ease-out-soft hover:border-brand/40 hover:shadow-lift motion-safe:hover:-translate-y-0.5"
    >
      <div className="min-w-0 p-5 sm:p-6">
        <p className="board text-ink-faint">{trip.role === "organizer" ? "Organizer" : "Traveler"}</p>
        <p className="mt-1 line-clamp-2 font-display text-2xl leading-tight font-medium break-words text-ink group-hover:text-brand-deep sm:text-3xl">{trip.name}</p>
        <div className="mt-5 grid grid-cols-2 gap-4 text-sm">
          <div className="min-w-0">
            <p className="board text-ink-faint">Destination</p>
            <p className="mt-1 flex items-center gap-1.5 truncate font-medium">
              {destination ? (
                <>
                  <MapPin aria-hidden="true" className="size-3.5 shrink-0 text-brand" />
                  <span className="truncate">{destination}</span>
                </>
              ) : (
                <>
                  <Compass aria-hidden="true" className="size-3.5 shrink-0 text-brand" /> Deciding together
                </>
              )}
            </p>
          </div>
          <div>
            <p className="board text-ink-faint">Status</p>
            <p className="mt-1 font-medium">{STATUS_LABEL[trip.status]}</p>
          </div>
        </div>
      </div>
      <div className="relative flex w-32 flex-col items-center justify-center gap-3 border-l-2 border-dashed border-line bg-mist/60 p-4 text-center sm:w-40">
        <span aria-hidden="true" className="absolute -top-3 -left-3 size-6 rounded-full border border-line bg-canvas" />
        <span aria-hidden="true" className="absolute -bottom-3 -left-3 size-6 rounded-full border border-line bg-canvas" />
        <p className="board text-ink-faint">Check-in</p>
        {trip.myCheckin === "submitted" ? (
          <Pill tone="success">Done</Pill>
        ) : (
          <Pill tone="warning">{trip.myCheckin === "draft" ? "In progress" : "To do"}</Pill>
        )}
        <span className="inline-flex items-center gap-1 text-xs font-medium text-brand">
          Open <ArrowRight aria-hidden="true" className="size-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}

function Inspiration() {
  const picks = COMMUNITY_TRIPS.filter((t) => t.categories.includes("weekend")).slice(0, 3);
  return (
    <section aria-labelledby="inspo-heading" className="mt-20">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="board flex items-center gap-2 text-brand">
            Inspiration <SampleLabel>Sample ideas</SampleLabel>
          </p>
          <h2 id="inspo-heading" className="mt-2 font-display text-3xl font-medium tracking-tight">
            Weekend escapes to steal
          </h2>
        </div>
        <Link href="/community" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-deep">
          Explore the Community preview <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      <ul className="mt-6 grid gap-5 sm:grid-cols-3">
        {picks.map((t) => (
          <li key={t.id}>
            <Link href={`/plan?from=${t.id}`} className="group block">
              <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-mist">
                <Image src={LIBRARY[t.cover].src} alt={LIBRARY[t.cover].alt} fill sizes="(min-width: 640px) 33vw, 100vw" className="object-cover transition-transform duration-700 ease-out-soft motion-safe:group-hover:scale-105" />
              </div>
              <p className="mt-3 font-display text-xl font-medium group-hover:text-brand-deep">{t.title}</p>
              <p className="text-sm text-ink-muted">
                {t.destination} · {t.nights} {t.nights === 1 ? "night" : "nights"} · Plan it with friends
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-5 lg:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className="h-44 animate-pulse rounded-card bg-mist" />
      ))}
    </div>
  );
}
