import { Compass, MapPin } from "lucide-react";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Container } from "@/components/ui/primitives";
import { CheckinBanner } from "@/components/trip-hq/checkin-banner";
import { STAGE_LABEL, checkinPrompt, deriveStage } from "@/domain/trip/stage";
import { requireUser } from "@/server/auth";
import { getMyCheckinProgress } from "@/server/checkins";
import { getRoster, getTripForMember } from "@/server/trips";
import { TripTabs, TripTabsFallback } from "./trip-tabs";

export default function TripHqLayout({ children, params }: LayoutProps<"/trips/[tripId]">) {
  return (
    <div className="pb-24">
      <div className="relative overflow-hidden bg-midnight text-white">
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full opacity-25" preserveAspectRatio="none" viewBox="0 0 1200 300">
          <path d="M-20 260 C 300 120, 700 300, 1220 40" fill="none" stroke="var(--color-lilac)" strokeWidth="1.5" strokeDasharray="2 10" strokeLinecap="round" />
        </svg>
        <Container className="relative pt-10 pb-8">
          <Suspense fallback={<HeaderSkeleton />}>
            <TripHeader params={params} />
          </Suspense>
        </Container>
      </div>
      <div className="sticky top-16 z-30 border-b border-line bg-canvas/95 backdrop-blur">
        <Container>
          <Suspense fallback={<TripTabsFallback />}>
            <TripTabs />
          </Suspense>
        </Container>
      </div>
      <Container className="pt-10">
        <Suspense fallback={null}>
          <MyCheckinBanner params={params} />
        </Suspense>
        {children}
      </Container>
    </div>
  );
}

/** Shown on every Trip HQ tab until the member has submitted their check-in. */
async function MyCheckinBanner({ params }: { params: LayoutProps<"/trips/[tripId]">["params"] }) {
  const { tripId } = await params;
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) return null;
  const { status, progress } = await getMyCheckinProgress(trip.id, user.id);
  const prompt = checkinPrompt(trip.id, status, progress);
  return prompt ? <CheckinBanner prompt={prompt} /> : null;
}

async function TripHeader({ params }: { params: LayoutProps<"/trips/[tripId]">["params"] }) {
  const { tripId } = await params;
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  const roster = await getRoster(trip.id);
  const stage = deriveStage({
    status: trip.status,
    memberCount: roster.length,
    submittedCount: roster.filter((r) => r.checkin === "submitted").length,
    expectedGroupSize: trip.expectedGroupSize,
  });

  const submitted = roster.filter((r) => r.checkin === "submitted").length;
  const destination = trip.destinationMode === "known" ? trip.destination : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
      <div className="min-w-0">
        <p className="board text-sky">Trip HQ</p>
        <h1 className="mt-2 font-display text-4xl leading-tight font-medium tracking-tight break-words sm:text-5xl">{trip.name}</h1>
      </div>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-white/10 text-sm sm:grid-cols-4 lg:min-w-[34rem]">
        <div className="bg-midnight-soft px-4 py-3">
          <dt className="board text-white/55">Destination</dt>
          <dd className="mt-1 flex items-center gap-1.5 truncate font-medium">
            {destination ? (
              <>
                <MapPin aria-hidden="true" className="size-3.5 shrink-0 text-lilac" />
                <span className="truncate">{destination}</span>
              </>
            ) : (
              <>
                <Compass aria-hidden="true" className="size-3.5 shrink-0 text-lilac" /> Deciding together
              </>
            )}
          </dd>
        </div>
        <div className="bg-midnight-soft px-4 py-3">
          <dt className="board text-white/55">Travelers</dt>
          <dd className="mt-1 font-medium">
            {roster.length}
            {trip.expectedGroupSize && trip.expectedGroupSize > roster.length ? <span className="text-white/55"> of {trip.expectedGroupSize}</span> : null}
          </dd>
        </div>
        <div className="bg-midnight-soft px-4 py-3">
          <dt className="board text-white/55">Checked in</dt>
          <dd className="mt-1 font-medium">
            {submitted} of {roster.length}
          </dd>
        </div>
        <div className="bg-midnight-soft px-4 py-3">
          <dt className="board text-white/55">Stage</dt>
          <dd className="mt-1 flex items-center gap-1.5 font-medium">
            <span aria-hidden="true" className={stage === "ready_to_plan" || stage === "planning" ? "size-2 rounded-full bg-success" : "size-2 rounded-full bg-peach"} />
            {STAGE_LABEL[stage]}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function HeaderSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="h-4 w-24 animate-pulse rounded bg-white/10" />
      <div className="mt-3 h-11 w-2/3 animate-pulse rounded-lg bg-white/10" />
    </div>
  );
}
