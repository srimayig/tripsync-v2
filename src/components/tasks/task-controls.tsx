"use client";

import { useState, useTransition } from "react";
import { removeTaskAction, setTaskStatusAction, setTaskVerifiedAction } from "@/app/trips/[tripId]/(hq)/tasks/actions";
import { Button } from "@/components/ui/button";
import { inputClasses } from "@/components/ui/form";

const STATUS_LABEL = { todo: "To do", in_progress: "In progress", booked: "Booked by a traveler", done: "Done" } as const;

export function TaskControls({
  tripId,
  taskId,
  status,
  needsVerification,
  canEdit,
  canRemove,
}: {
  tripId: string;
  taskId: string;
  status: keyof typeof STATUS_LABEL;
  needsVerification: boolean;
  canEdit: boolean;
  canRemove: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | undefined>();
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => setError((await fn()).error));
  if (!canEdit) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm">
          <span className="sr-only">Status</span>
          <select
            className={`${inputClasses} py-1.5 text-sm`}
            value={status}
            disabled={pending}
            onChange={(e) => run(() => setTaskStatusAction(tripId, taskId, e.target.value))}
          >
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <Button variant="ghost" disabled={pending} onClick={() => run(() => setTaskVerifiedAction(tripId, taskId, needsVerification))}>
          {needsVerification ? "Mark as confirmed by me" : "Mark as needing a check"}
        </Button>
        {canRemove ? (
          <Button variant="ghost" disabled={pending} onClick={() => run(() => removeTaskAction(tripId, taskId))}>
            Remove
          </Button>
        ) : null}
      </div>
      {error ? <p role="alert" className="text-sm text-terracotta-ink">{error}</p> : null}
    </div>
  );
}
