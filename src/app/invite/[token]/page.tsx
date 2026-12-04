import { Link2Off, Users } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/primitives";
import { PHOTOS } from "@/content/photos";
import { getCurrentUser } from "@/server/auth";
import { previewInvitation } from "@/server/invitations";
import { JoinButton } from "./join-button";

export const metadata: Metadata = {
  title: "You’re invited",
  // Invite URLs are bearer secrets; keep them out of search engines and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <div className="relative isolate flex min-h-[calc(100dvh-4rem)] items-center justify-center px-5 py-16">
      <Image src={PHOTOS.roadTrip.src} alt="" fill preload sizes="100vw" className="-z-20 object-cover" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-canvas/80 backdrop-blur-sm" />
      <div className="w-full max-w-lg rounded-card bg-canvas p-8 shadow-lift sm:p-12">
        <Suspense fallback={<div className="h-64" aria-busy="true" />}>
          <Invite params={params} />
        </Suspense>
      </div>
    </div>
  );
}

async function Invite({ params }: { params: PageProps<"/invite/[token]">["params"] }) {
  const { token } = await params;
  const [preview, user] = await Promise.all([previewInvitation(token), getCurrentUser()]);

  if (preview.status !== "valid") {
    const message = {
      invalid: "This invite link isn’t valid. Double-check you copied the whole thing.",
      expired: "This invite link has expired.",
      revoked: "This invite link was turned off by the organizer.",
      exhausted: "This invite link has reached its limit.",
    }[preview.status];
    return (
      <div className="text-center">
        <Link2Off aria-hidden="true" className="mx-auto size-10 text-coral" />
        <h1 className="mt-4 font-display text-3xl font-medium">Link not available</h1>
        <p className="mt-3 text-ink-muted">{message} Ask your organizer for a fresh link.</p>
        <ButtonLink href={user ? "/trips" : "/"} variant="secondary" className="mt-8">
          {user ? "Go to my trips" : "Go to TripSync"}
        </ButtonLink>
      </div>
    );
  }

  const next = `/invite/${token}`;
  return (
    <div>
      <Eyebrow>You’re invited</Eyebrow>
      <h1 className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance">
        {preview.organizerName} wants you on <span className="text-brand italic">{preview.tripName}</span>
      </h1>
      <p className="mt-4 inline-flex items-center gap-2 text-ink-muted">
        <Users aria-hidden="true" className="size-4" />
        {preview.memberCount} {preview.memberCount === 1 ? "person has" : "people have"} joined so far
      </p>
      <p className="mt-6 leading-relaxed text-ink-muted">
        Join, then take a quick check-in. Your budget stays private, and TripSync finds a plan that works for the
        whole group.
      </p>

      <div className="mt-8">
        {user ? (
          <JoinButton token={token} />
        ) : (
          <div className="flex flex-col gap-3">
            <ButtonLink href={`/login?${new URLSearchParams({ next })}`} size="lg">
              Sign in to join
            </ButtonLink>
            <p className="text-sm text-ink-muted">
              TripSync is in a closed beta. If you don’t have an account yet, ask {preview.organizerName} to request
              one from the TripSync team.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
