import { ArrowRight, Compass, MapPin, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Container, Eyebrow, Pill } from "@/components/ui/primitives";
import { memberLandingPath } from "@/domain/trip/stage";
import { requireUser } from "@/server/auth";
import { listMyTrips } from "@/server/trips";

export const metadata: Metadata = { title: "My trips" };

export default function TripsPage() {
  return (
    <Container className="py-12 md:py-16">
      <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
        <div>
          <Eyebrow>Your trips</Eyebrow>
          <h1 className="mt-3 font-display text-4xl font-medium tracking-tight sm:text-5xl">Where to next?</h1>
        </div>
        <ButtonLink href="/plan" size="lg">
          <Plus aria-hidden="true" className="size-4" />
          New trip
        </ButtonLink>
      </div>
      <Suspense fallback={<div className="mt-10 h-48 animate-pulse rounded-[1.5rem] bg-sand" />}>
        <TripList />
      </Suspense>
    </Container>
  );
}

async function TripList() {
  const user = await requireUser("/trips");
  const trips = await listMyTrips(user.id);

  if (trips.length === 0) {
    return (
      <div className="mt-10 rounded-[1.75rem] border border-dashed border-line p-10 text-center sm:p-16">
        <Compass aria-hidden="true" className="mx-auto size-10 text-forest" />
        <h2 className="mt-4 font-display text-3xl font-medium">No trips yet</h2>
        <p className="mx-auto mt-2 max-w-md text-ink-muted">
          Start one and invite your friends, or open an invite link someone sent you.
        </p>
        <ButtonLink href="/plan" size="lg" className="mt-8">
          Plan your first trip
        </ButtonLink>
      </div>
    );
  }

  return (
    <ul className="mt-10 divide-y divide-line border-y border-line">
      {trips.map((t) => {
        const needsCheckin = t.myCheckin !== "submitted";
        return (
          <li key={t.id}>
            <Link
              href={memberLandingPath(t.id, t.myCheckin)}
              className="group flex flex-col gap-3 py-6 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate font-display text-2xl font-medium text-ink group-hover:text-forest">{t.name}</p>
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-ink-muted">
                  {t.destinationMode === "known" ? (
                    <>
                      <MapPin aria-hidden="true" className="size-3.5" /> {t.destination}
                    </>
                  ) : (
                    <>
                      <Compass aria-hidden="true" className="size-3.5" /> Destination open
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  {t.role === "organizer" ? "You’re organizing" : "You’re a traveler"}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {needsCheckin ? (
                  <Pill tone="sun">{t.myCheckin === "draft" ? "Finish your check-in" : "Check in"}</Pill>
                ) : (
                  <Pill tone="forest">Checked in</Pill>
                )}
                <ArrowRight
                  aria-hidden="true"
                  className="size-5 text-ink-faint transition-transform group-hover:text-ink motion-safe:group-hover:translate-x-1"
                />
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
