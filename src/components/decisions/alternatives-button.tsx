"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { requestAlternativesAction } from "@/app/trips/[tripId]/(hq)/decisions/actions";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form";
import type { ActionState } from "./action-button";

const GOALS = [
  { id: "compatible", label: "Find a compatible alternative" },
  { id: "cheaper", label: "Find a more affordable option" },
  { id: "rebalance", label: "Rebalance the day" },
] as const;

/**
 * Asks the AI for alternatives to a proposal. Paid, so: explicit choice,
 * a confirmation, disabled while running, and offered once per proposal.
 */
export function AlternativesButton({ tripId, proposalId, conflict }: { tripId: string; proposalId: string; conflict: boolean }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<ActionState>({});
  const [goal, setGoal] = useState<(typeof GOALS)[number] | null>(null);

  if (pending) {
    return (
      <p role="status" className="inline-flex items-center gap-2 text-sm text-ink-muted">
        <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
        Looking for alternatives and checking each one against everyone’s constraints…
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium text-ink">{conflict ? "Plan B" : "Explore other options"}</p>
      {goal ? (
        <div className="rounded-2xl border border-amber/40 bg-amber-soft/60 p-4 text-sm">
          <p className="font-medium text-ink">{goal.label}?</p>
          <p className="mt-1 text-ink-muted">
            TripSync’s AI suggests up to two alternatives (one request, counted toward today’s planning limit). Each is
            checked against everyone’s constraints; nothing changes unless the group approves one.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => start(async () => setState(await requestAlternativesAction(tripId, proposalId, goal.id)))}>
              <Sparkles aria-hidden="true" className="size-4" /> Suggest alternatives
            </Button>
            <Button variant="ghost" onClick={() => setGoal(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {GOALS.map((g) => (
            <Button key={g.id} variant={g.id === "compatible" && conflict ? "primary" : "secondary"} onClick={() => setGoal(g)}>
              {g.label}
            </Button>
          ))}
        </div>
      )}
      {state.error ? <Alert>{state.error}</Alert> : null}
    </div>
  );
}
