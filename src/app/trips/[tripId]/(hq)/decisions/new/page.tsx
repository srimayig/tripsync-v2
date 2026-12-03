import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ProposalForm, type FormMode } from "@/components/decisions/proposal-form";
import { Eyebrow } from "@/components/ui/primitives";
import { requireUser } from "@/server/auth";
import { planOf } from "@/server/collaboration/queries";
import { getInspiration } from "@/server/inspiration";
import { getLatestItinerary } from "@/server/planning/queries";
import { getTripForMember } from "@/server/trips";

export const metadata: Metadata = { title: "Propose a change" };

export default function NewProposalPage(props: PageProps<"/trips/[tripId]/decisions/new">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-[1.5rem] bg-sand" />}>
      <NewProposal {...props} />
    </Suspense>
  );
}

const MODES: FormMode[] = ["replace", "add", "remove", "cost"];
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);
const int = (v: string | null) => (v && /^\d{1,2}$/.test(v) ? Number(v) : null);

async function NewProposal({ params, searchParams }: PageProps<"/trips/[tripId]/decisions/new">) {
  const { tripId } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/trips/${tripId}/decisions/new`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  const itinerary = await getLatestItinerary(trip.id);
  if (!itinerary) redirect(`/trips/${trip.id}/decisions`);

  const type = one(sp.type);
  const mode: FormMode = MODES.includes(type as FormMode) ? (type as FormMode) : "replace";
  const inspirationId = one(sp.inspiration);
  const ideas = inspirationId ? await getInspiration(trip.id, user.id) : null;
  const idea = ideas?.find((i) => i.id === inspirationId) ?? null;

  return (
    <div className="flex flex-col gap-8">
      <section className="max-w-2xl">
        <Eyebrow>Propose a change</Eyebrow>
        <h2 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">What would you change?</h2>
        <p className="mt-3 text-ink-muted">
          Against version {itinerary.version} of the plan. TripSync checks your proposal privately against everyone’s
          budgets and needs, then the group decides.{" "}
          <Link href={`/trips/${trip.id}/decisions`} className="text-forest hover:underline">
            Back to decisions
          </Link>
        </p>
      </section>
      <ProposalForm
        tripId={trip.id}
        itineraryId={itinerary.id}
        plan={planOf(itinerary)}
        initial={{ mode: idea ? "add" : mode, day: int(one(sp.day)), position: int(one(sp.position)), cost: one(sp.cost) }}
        inspiration={idea ? { id: idea.id, title: idea.title ?? idea.place ?? "An idea from the board", note: idea.note } : null}
      />
    </div>
  );
}
