"use client";

import { useState, useTransition } from "react";
import { addSuggestedTasksAction } from "@/app/trips/[tripId]/(hq)/tasks/actions";
import { Button } from "@/components/ui/button";

const CATEGORY_LABEL = { lodging: "Stay", transport: "Travel", activity: "Activity", other: "Prep" } as const;

/**
 * Tasks suggested from the itinerary. Adding one creates an ordinary task
 * ("to do", unconfirmed). The server recomputes the suggestions; only keys
 * are sent.
 */
export function SuggestedTasks({
  tripId,
  version,
  suggestions,
  action = addSuggestedTasksAction,
}: {
  tripId: string;
  /** Defaults to the real action; the dev preview passes an in-memory one. */
  action?: (tripId: string, keys: string[]) => Promise<{ error?: string }>;
  version: number;
  suggestions: { key: string; category: keyof typeof CATEGORY_LABEL; title: string }[];
}) {
  const [pending, start] = useTransition();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const add = (keys: string[], busy: string) =>
    start(async () => {
      setBusyKey(busy);
      setError((await action(tripId, keys)).error);
      setBusyKey(null);
    });

  return (
    <section aria-labelledby="suggested-heading" className="rounded-card border border-line bg-paper p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="suggested-heading" className="font-display text-2xl font-medium">Suggested from the itinerary</h3>
          <p className="mt-1 text-sm text-ink-muted">
            From version {version}. Adding one makes it a task for the group; nothing is booked.
          </p>
        </div>
        {suggestions.length > 1 ? (
          <Button variant="secondary" disabled={pending} onClick={() => add(suggestions.map((s) => s.key).slice(0, 40), "*")}>
            {busyKey === "*" ? "Adding…" : `Add all ${suggestions.length}`}
          </Button>
        ) : null}
      </div>
      <ul className="mt-5 flex flex-col divide-y divide-line">
        {suggestions.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0">
              <span className="board text-ink-faint">{CATEGORY_LABEL[s.category]}</span>
              <p className="text-sm text-ink">{s.title}</p>
            </div>
            <Button variant="ghost" disabled={pending} onClick={() => add([s.key], s.key)}>
              {busyKey === s.key ? "Adding…" : "Add"}
              <span className="sr-only"> {s.title}</span>
            </Button>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-coral-ink">
          {error}
        </p>
      ) : null}
    </section>
  );
}
