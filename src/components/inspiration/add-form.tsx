"use client";

import { useActionState, useEffect, useRef } from "react";
import { addInspirationAction, type InspirationState } from "@/app/trips/[tripId]/(hq)/inspiration/actions";
import { Button } from "@/components/ui/button";
import { Alert, Field, TextInput, inputClasses } from "@/components/ui/form";

export function AddInspirationForm({ tripId }: { tripId: string }) {
  const [state, action, pending] = useActionState<InspirationState, FormData>(addInspirationAction.bind(null, tripId), {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.done) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} className="flex flex-col gap-4 rounded-[1.5rem] border border-line bg-white/50 p-6 shadow-soft">
      <Field id="url" label="Link" hint="A TikTok, Instagram, YouTube or any web link (https)." error={state.fieldErrors?.url}>
        <TextInput id="url" name="url" type="url" inputMode="url" required maxLength={2048} placeholder="https://www.tiktok.com/@…" aria-describedby="url-hint url-error" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="title" label="What is it? (optional)">
          <TextInput id="title" name="title" maxLength={120} placeholder="Sunrise hike to the lookout" />
        </Field>
        <Field id="place" label="Place (optional)">
          <TextInput id="place" name="place" maxLength={120} placeholder="Point Reyes" />
        </Field>
      </div>
      <Field id="note" label="Why it caught your eye (optional)">
        <textarea id="note" name="note" maxLength={500} rows={2} className={inputClasses} />
      </Field>
      <p className="text-xs text-ink-faint">
        TripSync doesn’t open or analyze links. Others (and the AI planner, if you choose) see only what you type here.
      </p>
      {state.error ? <Alert>{state.error}</Alert> : null}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add to the board"}
        </Button>
      </div>
    </form>
  );
}
