"use client";

import { Check, Copy, Link2, LoaderCircle, RefreshCw, Share2 } from "lucide-react";
import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, inputClasses } from "@/components/ui/form";
import { LocalDate } from "@/components/ui/local-date";
import { cn } from "@/lib/cn";
import { createInviteAction, resetInviteAction } from "./actions";

const noopSubscribe = () => () => {};

export function InvitePanel({
  tripId,
  tripName,
  inviteUrl,
  expiresAt,
}: {
  tripId: string;
  tripName: string;
  inviteUrl: string | null;
  expiresAt: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Web Share is only known in the browser; render without it on the server.
  const canShare = useSyncExternalStore(
    noopSubscribe,
    () => "share" in navigator,
    () => false,
  );

  function run(action: () => Promise<{ error?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
    });
  }

  async function copy() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn’t copy automatically. Select the link and copy it.");
    }
  }

  async function share() {
    if (!inviteUrl) return;
    try {
      await navigator.share({ title: tripName, text: `Join "${tripName}" on TripSync`, url: inviteUrl });
    } catch {
      // User dismissed the share sheet.
    }
  }

  return (
    <div className="rounded-card bg-brand-deep p-6 text-canvas sm:p-8">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-canvas/10">
          <Link2 aria-hidden="true" className="size-5 text-amber" />
        </span>
        <div>
          <h2 className="font-display text-2xl font-medium">Invite your group</h2>
          <p className="text-sm text-canvas/70">Anyone with the link can join after signing in.</p>
        </div>
      </div>

      {error ? (
        <div className="mt-5">
          <Alert>{error}</Alert>
        </div>
      ) : null}

      {inviteUrl ? (
        <>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="invite-url" className="sr-only">
              Invite link
            </label>
            <input
              id="invite-url"
              readOnly
              value={inviteUrl}
              onFocus={(e) => e.currentTarget.select()}
              className={cn(inputClasses, "border-canvas/20 bg-canvas/10 font-mono text-sm text-canvas focus:bg-canvas/15")}
            />
            <Button variant="inverse" onClick={copy} className="h-auto shrink-0 py-3">
              {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
              <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
            </Button>
            {canShare ? (
              <Button variant="inverse" onClick={share} className="h-auto shrink-0 py-3">
                <Share2 aria-hidden="true" className="size-4" />
                Share
              </Button>
            ) : null}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-canvas/60">
            <span>
              {expiresAt ? (
                <>
                  Expires <LocalDate iso={expiresAt} />
                </>
              ) : null}
            </span>
            <button
              type="button"
              onClick={() => run(() => resetInviteAction(tripId))}
              disabled={pending}
              className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-canvas/80 underline-offset-4 hover:text-canvas hover:underline disabled:opacity-50"
            >
              {pending ? (
                <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
              ) : (
                <RefreshCw aria-hidden="true" className="size-3.5" />
              )}
              Turn off this link and make a new one
            </button>
          </div>
        </>
      ) : (
        <Button variant="inverse" size="lg" className="mt-6" disabled={pending} onClick={() => run(() => createInviteAction(tripId))}>
          {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Link2 aria-hidden="true" className="size-4" />}
          Create invite link
        </Button>
      )}
    </div>
  );
}
