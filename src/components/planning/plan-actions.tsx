"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import {
  buildItineraryAction,
  exploreGetawaysAction,
  selectOptionAction,
  type PlanActionState,
} from "@/app/trips/[tripId]/(hq)/getaways/actions";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form";
import { BlockersList } from "./parts";

/**
 * Buttons that start paid AI work. Nothing here runs on render or refresh;
 * each call is an explicit click, and the button stays disabled while a
 * request is in flight (the database also rejects concurrent duplicates).
 */

function Outcome({ state }: { state: PlanActionState }) {
  if (state.error) return <Alert>{state.error}</Alert>;
  if (state.blockers?.length) {
    return (
      <div>
        <p className="mb-3 text-sm text-ink-muted">
          No AI request was made: the group’s hard limits can’t all be met as they stand.
        </p>
        <BlockersList blockers={state.blockers} />
      </div>
    );
  }
  return null;
}

function Working({ label }: { label: string }) {
  return (
    <p role="status" className="inline-flex items-center gap-2 text-sm text-ink-muted">
      <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
      {label}
    </p>
  );
}

export function ExploreButton({ tripId, label, variant = "primary" }: { tripId: string; label: string; variant?: "primary" | "secondary" }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<PlanActionState>({});
  const run = (proceed: boolean) =>
    start(async () => {
      setState(await exploreGetawaysAction(tripId, proceed));
    });

  return (
    <div className="flex flex-col gap-4">
      {state.confirm && !pending ? (
        <div className="rounded-2xl border border-amber/40 bg-amber-soft/60 p-5">
          <p className="font-medium text-ink">Plan with only the travelers who’ve checked in?</p>
          <p className="mt-1 text-sm text-ink-muted">{state.confirm}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => run(true)}>Plan with checked-in travelers</Button>
            <Button variant="ghost" onClick={() => setState({})}>
              Wait for everyone
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button variant={variant} size="lg" disabled={pending} onClick={() => run(false)}>
            <Sparkles aria-hidden="true" className="size-4" />
            {label}
          </Button>
        </div>
      )}
      {pending ? <Working label="Suggesting and checking options. This usually takes under a minute." /> : null}
      {!pending ? <Outcome state={state} /> : null}
    </div>
  );
}

export function SelectOptionButton({ tripId, optionId, selected }: { tripId: string; optionId: string; selected: boolean }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<PlanActionState>({});
  if (selected) return null;
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() => start(async () => setState(await selectOptionAction(tripId, optionId)))}
      >
        {pending ? "Selecting…" : "Develop this option"}
      </Button>
      {state.error ? <Alert>{state.error}</Alert> : null}
    </div>
  );
}

export function BuildItineraryButton({ tripId, label }: { tripId: string; label: string }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<PlanActionState>({});
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button size="lg" disabled={pending} onClick={() => start(async () => setState(await buildItineraryAction(tripId)))}>
          <Sparkles aria-hidden="true" className="size-4" />
          {label}
        </Button>
      </div>
      {pending ? <Working label="Building the day-by-day plan and checking it. This can take a minute or two." /> : null}
      {!pending ? <Outcome state={state} /> : null}
    </div>
  );
}
