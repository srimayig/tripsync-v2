import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckInWizard } from "@/components/check-in/wizard";
import { requireUser } from "@/server/auth";
import { getMyCheckin } from "@/server/checkins";
import { getTripForMember } from "@/server/trips";
import { saveCheckinDraft, submitCheckinAction } from "./actions";

export const metadata: Metadata = { title: "Check in" };

export default function CheckInPage({ params }: PageProps<"/trips/[tripId]/check-in">) {
  return (
    <Suspense fallback={<WizardSkeleton />}>
      <CheckIn params={params} />
    </Suspense>
  );
}

async function CheckIn({ params }: { params: PageProps<"/trips/[tripId]/check-in">["params"] }) {
  const { tripId } = await params;
  const user = await requireUser(`/trips/${tripId}/check-in`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  const checkin = await getMyCheckin(trip.id, user.id);

  return (
    <CheckInWizard
      trip={{
        id: trip.id,
        name: trip.name,
        destinationMode: trip.destinationMode,
        destination: trip.destination,
      }}
      initialForm={checkin.form}
      initialStep={checkin.step}
      status={checkin.status}
      fromPreferences={checkin.fromPreferences}
      saveDraft={saveCheckinDraft.bind(null, trip.id)}
      submit={submitCheckinAction.bind(null, trip.id)}
    />
  );
}

function WizardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-16" aria-busy="true" aria-label="Loading your check-in">
      <div className="h-2 w-full animate-pulse rounded-full bg-mist" />
      <div className="mt-12 h-10 w-3/4 animate-pulse rounded-xl bg-mist" />
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-2xl bg-mist/70" />
        ))}
      </div>
    </div>
  );
}
