import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LocalDate } from "@/components/ui/local-date";
import { Eyebrow, Pill } from "@/components/ui/primitives";
import type { CheckinStatus } from "@/domain/trip/stage";
import { requireUser } from "@/server/auth";
import { getActiveInvitation } from "@/server/invitations";
import { getRoster, getTripForMember } from "@/server/trips";
import { InvitePanel } from "./invite-panel";

export const metadata: Metadata = { title: "Travelers" };

const CHECKIN: Record<CheckinStatus, { label: string; tone: "forest" | "sun" | "neutral" }> = {
  submitted: { label: "Checked in", tone: "forest" },
  draft: { label: "In progress", tone: "sun" },
  not_started: { label: "Not started", tone: "neutral" },
};

export default function TravelersPage({ params }: PageProps<"/trips/[tripId]/travelers">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-[1.5rem] bg-sand" />}>
      <Travelers params={params} />
    </Suspense>
  );
}

async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  // Links point at the deployment the organizer is using (production or preview).
  return host ? `${proto}://${host}` : (process.env.NEXT_PUBLIC_SITE_URL ?? "");
}

async function Travelers({ params }: { params: PageProps<"/trips/[tripId]/travelers">["params"] }) {
  const { tripId } = await params;
  const user = await requireUser(`/trips/${tripId}/travelers`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();

  const isOrganizer = trip.role === "organizer";
  const [roster, invitation, origin] = await Promise.all([
    getRoster(trip.id),
    isOrganizer ? getActiveInvitation(trip.id) : Promise.resolve(null),
    siteOrigin(),
  ]);
  const organizer = roster.find((r) => r.role === "organizer");
  const submitted = roster.filter((r) => r.checkin === "submitted").length;

  return (
    <div className="grid gap-12 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
      <section aria-labelledby="roster-heading">
        <div className="flex items-end justify-between gap-4">
          <div>
            <Eyebrow>Travelers</Eyebrow>
            <h2 id="roster-heading" className="mt-3 font-display text-3xl font-medium tracking-tight">
              Who’s coming
            </h2>
          </div>
          <p className="text-sm text-ink-muted">
            {submitted} of {roster.length} checked in
          </p>
        </div>

        <ul className="mt-8 divide-y divide-line border-y border-line">
          {roster.map((r) => (
            <li key={r.userId} className="flex items-center gap-4 py-4">
              <span
                aria-hidden="true"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-forest-soft font-display text-lg font-medium text-forest-deep"
              >
                {r.displayName.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink">
                  {r.displayName}
                  {r.isMe ? <span className="font-normal text-ink-faint"> (you)</span> : null}
                </p>
                <p className="text-sm text-ink-muted">
                  {r.role === "organizer" ? "Organizer" : "Traveler"} · joined{" "}
                  <LocalDate iso={r.joinedAt} />
                </p>
              </div>
              <Pill tone={CHECKIN[r.checkin].tone}>{CHECKIN[r.checkin].label}</Pill>
            </li>
          ))}
        </ul>

        <p className="mt-6 flex items-start gap-2 text-sm text-ink-muted">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-forest" />
          Budgets, dietary and accessibility details are never shown here, even to the organizer.
        </p>
      </section>

      <aside>
        {isOrganizer ? (
          <InvitePanel
            tripId={trip.id}
            tripName={trip.name}
            inviteUrl={invitation ? `${origin}/invite/${invitation.token}` : null}
            expiresAt={invitation?.expiresAt ?? null}
          />
        ) : (
          <div className="rounded-[1.5rem] bg-sand p-6 sm:p-8">
            <h2 className="font-display text-2xl font-medium">Know someone who should come?</h2>
            <p className="mt-2 text-ink-muted">
              Ask {organizer?.displayName ?? "the organizer"} for the invite link. Only organizers can share it.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
