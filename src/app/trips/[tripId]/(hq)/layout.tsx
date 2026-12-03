import { Compass, MapPin } from "lucide-react";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Container, Pill } from "@/components/ui/primitives";
import { CheckinBanner } from "@/components/trip-hq/checkin-banner";
import { STAGE_LABEL, checkinPrompt, deriveStage } from "@/domain/trip/stage";
import { requireUser } from "@/server/auth";
import { getMyCheckinProgress } from "@/server/checkins";
import { getRoster, getTripForMember } from "@/server/trips";
import { TripTabs, TripTabsFallback } from "./trip-tabs";

export default function TripHqLayout({ children, params }: LayoutProps<"/trips/[tripId]">) {
  return (
    <div className="pb-24">
      <div className="bg-sand/50">
        <Container className="pt-10">
          <Suspense fallback={<HeaderSkeleton />}>
            <TripHeader params={params} />
          </Suspense>
          <div className="mt-8">
            <Suspense fallback={<TripTabsFallback />}>
              <TripTabs />
            </Suspense>
          </div>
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

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
          {trip.destinationMode === "known" ? (
            <>
              <MapPin aria-hidden="true" className="size-4 text-forest" /> {trip.destination}
            </>
          ) : (
            <>
              <Compass aria-hidden="true" className="size-4 text-forest" /> Destination open
            </>
          )}
        </p>
        <h1 className="mt-2 font-display text-4xl leading-tight font-medium tracking-tight break-words sm:text-5xl">
          {trip.name}
        </h1>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Pill tone={stage === "ready_to_plan" ? "forest" : "sun"}>{STAGE_LABEL[stage]}</Pill>
        <Pill>{roster.length} {roster.length === 1 ? "traveler" : "travelers"}</Pill>
      </div>
    </div>
  );
}

function HeaderSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="h-4 w-32 animate-pulse rounded bg-linen" />
      <div className="mt-3 h-11 w-2/3 animate-pulse rounded-xl bg-linen" />
    </div>
  );
}
