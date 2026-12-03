"use client";

import { useActionState, useEffect, useRef } from "react";
import { addTaskAction, type TaskState } from "@/app/trips/[tripId]/(hq)/tasks/actions";
import { Button } from "@/components/ui/button";
import { Alert, Field, TextInput, inputClasses } from "@/components/ui/form";

export function AddTaskForm({ tripId, members }: { tripId: string; members: { userId: string; name: string }[] }) {
  const [state, action, pending] = useActionState<TaskState, FormData>(addTaskAction.bind(null, tripId), {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.done) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} className="flex flex-col gap-4 rounded-[1.5rem] border border-line bg-white/50 p-6 shadow-soft">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="task-title" label="Task">
          <TextInput id="task-title" name="title" required maxLength={120} placeholder="Book the cabin" />
        </Field>
        <Field id="category" label="For">
          <select id="category" name="category" className={inputClasses} defaultValue="lodging">
            <option value="lodging">Lodging</option>
            <option value="transport">Transport</option>
            <option value="activity">Activity</option>
            <option value="other">Other</option>
          </select>
        </Field>
        <Field id="assignee" label="Who’s on it">
          <select id="assignee" name="assignee" className={inputClasses} defaultValue="">
            <option value="">Nobody yet</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>{m.name}</option>
            ))}
          </select>
        </Field>
        <Field id="reported" label="Amount paid or quoted, $ (optional)" hint="What a traveler reports. Not verified by TripSync.">
          <TextInput id="reported" name="reported" type="number" min={0} step={1} inputMode="numeric" aria-describedby="reported-hint" />
        </Field>
      </div>
      <Field id="link" label="Link (optional)" hint="Where to book or the listing, added by you. TripSync doesn’t open it.">
        <TextInput id="link" name="link" type="url" maxLength={2048} placeholder="https://" aria-describedby="link-hint" />
      </Field>
      <Field id="task-note" label="Note (optional)">
        <textarea id="task-note" name="note" rows={2} maxLength={500} className={inputClasses} />
      </Field>
      {state.error ? <Alert>{state.error}</Alert> : null}
      <div>
        <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add task"}</Button>
      </div>
    </form>
  );
}
