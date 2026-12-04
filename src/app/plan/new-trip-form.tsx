"use client";

import { Compass, LoaderCircle, MapPin, Sparkles } from "lucide-react";
import Image from "next/image";
import { useActionState, useState } from "react";
import { ChoiceCard, Question, Stepper } from "@/components/check-in/controls";
import { Button } from "@/components/ui/button";
import { Alert, Field, TextInput } from "@/components/ui/form";
import { createTripAction, type CreateTripState } from "./actions";

export type TripInspiration = { title: string; destination: string; photo: { src: string; alt: string } };

export function NewTripForm({ inspiration = null }: { inspiration?: TripInspiration | null }) {
  const [state, action, pending] = useActionState<CreateTripState, FormData>(createTripAction, {});
  const [mode, setMode] = useState<"open" | "known">(inspiration ? "known" : "open");
  const [groupSize, setGroupSize] = useState(4);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} className="flex flex-col gap-10">
      {state.error ? <Alert>{state.error}</Alert> : null}

      {inspiration ? (
        <div className="flex items-center gap-4 rounded-lg border border-brand/25 bg-brand-soft/60 p-3">
          <div className="relative size-16 shrink-0 overflow-hidden rounded-md">
            <Image src={inspiration.photo.src} alt="" fill sizes="64px" className="object-cover" />
          </div>
          <p className="text-sm text-ink">
            <span className="flex items-center gap-1.5 font-semibold">
              <Sparkles aria-hidden="true" className="size-4 text-brand" /> Inspired by a sample idea
            </span>
            <span className="text-ink-muted">
              &ldquo;{inspiration.title}&rdquo; from the Community preview. Only the destination is filled in. Your group&rsquo;s
              check-ins shape the actual plan.
            </span>
          </p>
        </div>
      ) : null}

      <Field
        id="name"
        label={<span className="text-base font-semibold">Name your trip</span>}
        hint="Something your friends will recognize. You can change it later."
        error={errors.name}
      >
        <TextInput
          id="name"
          name="name"
          required
          maxLength={80}
          placeholder="Spring break escape"
          className="font-display text-xl"
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? "name-error" : "name-hint"}
        />
      </Field>

      <Question legend="Do you know where you’re going?" error={errors.destination}>
        <input type="hidden" name="destinationMode" value={mode} />
        <div className="grid gap-3 sm:grid-cols-2">
          <ChoiceCard
            type="radio"
            name="mode"
            checked={mode === "open"}
            onChange={() => setMode("open")}
            icon={Compass}
            label="Help us decide"
            hint="We’ll find places that fit everyone."
          />
          <ChoiceCard
            type="radio"
            name="mode"
            checked={mode === "known"}
            onChange={() => setMode("known")}
            icon={MapPin}
            label="We have a place in mind"
            hint="We’ll plan around it."
          />
        </div>
        {mode === "known" ? (
          <div className="mt-4">
            <label htmlFor="destination" className="sr-only">
              Destination
            </label>
            <TextInput
              id="destination"
              name="destination"
              maxLength={120}
              placeholder="e.g. Lake Tahoe"
              defaultValue={inspiration?.destination}
              autoFocus={!inspiration}
              aria-invalid={!!errors.destination}
            />
          </div>
        ) : null}
      </Question>

      <Question legend="How many people are you expecting?" hint="Including you. A rough number is fine.">
        <input type="hidden" name="expectedGroupSize" value={groupSize} />
        <Stepper
          id="group-size"
          value={groupSize}
          onChange={setGroupSize}
          min={2}
          max={20}
          unit={(n) => (n === 1 ? "traveler" : "travelers")}
        />
      </Question>

      <div className="flex flex-col gap-3 border-t border-line pt-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-muted">Next: your own quick check-in. Then invite your group.</p>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
          Create trip <span aria-hidden="true">→</span>
        </Button>
      </div>
    </form>
  );
}
