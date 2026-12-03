"use client";

import { Heart } from "lucide-react";
import { useState, useTransition } from "react";
import { removeInspirationAction, toggleInterestAction, setPlanningUseAction } from "@/app/trips/[tripId]/(hq)/inspiration/actions";
import { Button } from "@/components/ui/button";

export function ItemActions({
  tripId,
  itemId,
  mine,
  meInterested,
  interested,
  useInPlanning,
}: {
  tripId: string;
  itemId: string;
  mine: boolean;
  meInterested: boolean;
  interested: number;
  useInPlanning: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | undefined>();
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => setError((await fn()).error));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={meInterested ? "primary" : "secondary"}
          disabled={pending}
          aria-pressed={meInterested}
          onClick={() => run(() => toggleInterestAction(tripId, itemId, !meInterested))}
        >
          <Heart aria-hidden="true" className="size-4" />
          {meInterested ? "Interested" : "I’m interested"} · {interested}
        </Button>
        {mine ? (
          <>
            <Button variant="ghost" disabled={pending} aria-pressed={useInPlanning} onClick={() => run(() => setPlanningUseAction(tripId, itemId, !useInPlanning))}>
              {useInPlanning ? "Stop using in planning" : "Use in planning"}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => run(() => removeInspirationAction(tripId, itemId))}>
              Remove
            </Button>
          </>
        ) : null}
      </div>
      {error ? <p role="alert" className="text-sm text-terracotta-ink">{error}</p> : null}
    </div>
  );
}
