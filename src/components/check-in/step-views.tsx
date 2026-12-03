"use client";

import { Check, Lock, MapPin, ShieldCheck } from "lucide-react";
import { useState } from "react";
import {
  ACCESSIBILITY,
  ACTIVITIES,
  ATMOSPHERES,
  BUDGET_PRESETS,
  DATE_FLEXIBILITY,
  DIETARY,
  DRIVER_ROLES,
  LANDSCAPES,
  MAX_TRAVEL_HOURS,
  PACES,
  ROOMING,
  STAY_TYPES,
  TRADEOFFS,
  TRANSPORT_MODES,
  labelOf,
} from "@/domain/checkin/options";
import {
  MAX_BUDGET_DOLLARS,
  MIN_BUDGET_DOLLARS,
  nonNegotiableCandidates,
  normalizeNonNegotiables,
  type CheckInForm,
} from "@/domain/checkin/schema";
import type { FieldErrors, StepId } from "@/domain/checkin/steps";
import { LANDSCAPE_PHOTOS } from "@/content/photos";
import { cn } from "@/lib/cn";
import { inputClasses } from "@/components/ui/form";
import { ChoiceCard, Chip, ImageChoice, Question, Segmented, Stepper, toggle } from "./controls";
import {
  ACCESSIBILITY_ICON,
  ACTIVITY_ICONS,
  ATMOSPHERE_ICONS,
  PACE_ICONS,
  ROOMING_ICONS,
  STAY_ICONS,
  TRANSPORT_ICONS,
} from "./visuals";

export type TripContext = {
  id: string;
  name: string;
  destinationMode: "open" | "known";
  destination: string | null;
};

export type StepProps = {
  form: CheckInForm;
  update: <K extends keyof CheckInForm>(key: K, value: CheckInForm[K]) => void;
  errors: FieldErrors;
  trip: TripContext;
};

export const STEP_COPY: Record<StepId, { title: (trip: TripContext) => string; lede?: string }> = {
  from: { title: () => "Where are you leaving from?", lede: "So we can tell how far is too far." },
  destination: {
    title: (t) => (t.destinationMode === "known" ? `You’re headed to ${t.destination}.` : "What kind of place is calling you?"),
  },
  dates: { title: () => "When can you get away?" },
  budget: {
    title: () => "What’s the most you’d spend, all-in?",
    lede: "Getting there, lodging, food and activities: everything, per person.",
  },
  vibe: { title: () => "What’s the vibe?", lede: "Pick up to three." },
  activities: { title: () => "What would you love to do?", lede: "Pick as many as you like, up to eight. Or skip." },
  pace: { title: () => "How full should the days be?" },
  transport: { title: () => "How should we get there?" },
  stay: { title: () => "Where would you like to stay?" },
  needs: {
    title: () => "Anything we should plan around?",
    lede: "Totally optional. Skip if nothing applies.",
  },
  priorities: { title: () => "When things don’t line up…", lede: "Tell us what matters most to you." },
  review: { title: () => "Ready to sync with the group?", lede: "Check your answers. You can edit any of them." },
};

const textareaClasses = cn(inputClasses, "min-h-24 resize-y");

function todayIso() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------

export function FromStep({ form, update, errors }: StepProps) {
  return (
    <div>
      <label htmlFor="departureCity" className="sr-only">
        Departure city
      </label>
      <div className="relative">
        <MapPin aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-forest" />
        <input
          id="departureCity"
          className={cn(inputClasses, "py-4 pl-12 font-display text-xl")}
          value={form.departureCity}
          onChange={(e) => update("departureCity", e.target.value)}
          placeholder="Berkeley, CA"
          autoComplete="address-level2"
          maxLength={80}
          aria-invalid={!!errors.departureCity}
          aria-describedby={errors.departureCity ? "departureCity-error" : undefined}
        />
      </div>
      {errors.departureCity ? (
        <p id="departureCity-error" role="alert" className="mt-3 text-sm text-terracotta-ink">
          {errors.departureCity}
        </p>
      ) : (
        <p className="mt-3 text-sm text-ink-faint">A city, town or campus is perfect.</p>
      )}
    </div>
  );
}

export function DestinationStep({ form, update, errors, trip }: StepProps) {
  if (trip.destinationMode === "known") {
    return (
      <Question
        legend="If something fits the group better, are you open to it?"
        error={errors.openToAlternatives}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <ChoiceCard
            type="radio"
            name="openToAlternatives"
            checked={form.openToAlternatives === true}
            onChange={() => update("openToAlternatives", true)}
            label="Open to ideas"
            hint="Show me alternatives if they’re a better fit."
          />
          <ChoiceCard
            type="radio"
            name="openToAlternatives"
            checked={form.openToAlternatives === false}
            onChange={() => update("openToAlternatives", false)}
            label={`Set on ${trip.destination}`}
            hint="That’s the trip I signed up for."
          />
        </div>
      </Question>
    );
  }

  return (
    <div className="flex flex-col gap-10">
      <Question legend="Pick any that sound good" hint="No picks means you’re open to anything.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {LANDSCAPES.map((l) => (
            <ImageChoice
              key={l.id}
              type="checkbox"
              name="landscapes"
              checked={form.landscapes.includes(l.id)}
              onChange={() => update("landscapes", toggle(form.landscapes, l.id))}
              label={l.label}
              image={LANDSCAPE_PHOTOS[l.id]}
            />
          ))}
        </div>
      </Question>
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor="wishlist" className="text-sm font-medium">
            Places on your wishlist <span className="font-normal text-ink-faint">(optional)</span>
          </label>
          <input
            id="wishlist"
            className={inputClasses}
            value={form.wishlist}
            onChange={(e) => update("wishlist", e.target.value)}
            placeholder="Big Sur, Joshua Tree"
            maxLength={200}
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="avoid" className="text-sm font-medium">
            Rather not go <span className="font-normal text-ink-faint">(optional)</span>
          </label>
          <input
            id="avoid"
            className={inputClasses}
            value={form.avoid}
            onChange={(e) => update("avoid", e.target.value)}
            placeholder="Somewhere you’ve been too often"
            maxLength={200}
          />
        </div>
      </div>
    </div>
  );
}

export function DatesStep({ form, update, errors }: StepProps) {
  const min = todayIso();
  const flex = form.dateFlexibility;
  return (
    <div className="flex flex-col gap-10">
      <Question legend="How set are your dates?" error={errors.dateFlexibility}>
        <div className="grid gap-3 sm:grid-cols-3">
          {DATE_FLEXIBILITY.map((o) => (
            <ChoiceCard
              key={o.id}
              type="radio"
              name="dateFlexibility"
              checked={flex === o.id}
              onChange={() => update("dateFlexibility", o.id)}
              label={o.label}
              hint={o.hint}
            />
          ))}
        </div>
      </Question>

      {flex === "fixed" || flex === "flexible" ? (
        <div className="grid gap-6 sm:grid-cols-2 motion-safe:animate-[fade-up_.4s_ease-out]">
          <div className="flex flex-col gap-2">
            <label htmlFor="startDate" className="text-sm font-medium">
              {flex === "fixed" ? "Leave on" : "Earliest I could leave"}
            </label>
            <input
              id="startDate"
              type="date"
              min={min}
              className={inputClasses}
              value={form.startDate}
              onChange={(e) => update("startDate", e.target.value)}
              aria-invalid={!!errors.startDate}
            />
            {errors.startDate ? <p role="alert" className="text-sm text-terracotta-ink">{errors.startDate}</p> : null}
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="endDate" className="text-sm font-medium">
              {flex === "fixed" ? "Back on" : "Latest I could be back"}
            </label>
            <input
              id="endDate"
              type="date"
              min={form.startDate || min}
              className={inputClasses}
              value={form.endDate}
              onChange={(e) => update("endDate", e.target.value)}
              aria-invalid={!!errors.endDate}
            />
            {errors.endDate ? <p role="alert" className="text-sm text-terracotta-ink">{errors.endDate}</p> : null}
          </div>
        </div>
      ) : null}

      {flex === "flexible" || flex === "unsure" ? (
        <Question legend="How long would you like to go?">
          <Stepper
            id="nights"
            value={form.nights}
            onChange={(n) => update("nights", n)}
            min={1}
            max={14}
            unit={(n) => (n === 1 ? "night" : "nights")}
          />
        </Question>
      ) : null}
    </div>
  );
}

export function BudgetStep({ form, update, errors }: StepProps) {
  const isPreset = form.budgetDollars !== null && (BUDGET_PRESETS as readonly number[]).includes(form.budgetDollars);
  const [custom, setCustom] = useState(!isPreset && form.budgetDollars !== null);
  return (
    <div className="flex flex-col gap-10">
      <div className="flex items-start gap-3 rounded-2xl bg-sun-soft/70 p-4 text-sm leading-relaxed">
        <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-terracotta-ink" />
        <p>
          <strong className="font-semibold">Private to you.</strong> The group never sees your number. TripSync only
          uses it to check whether options fit.
        </p>
      </div>

      <Question legend="Per person, for the whole trip" error={errors.budgetDollars}>
        <div className="flex flex-wrap gap-2">
          {BUDGET_PRESETS.map((amount) => (
            <Chip
              key={amount}
              type="radio"
              name="budgetPreset"
              checked={!custom && form.budgetDollars === amount}
              onChange={() => {
                setCustom(false);
                update("budgetDollars", amount);
              }}
              label={amount === 1000 ? "$1,000" : `$${amount}`}
            />
          ))}
          <Chip
            type="radio"
            name="budgetPreset"
            checked={custom}
            onChange={() => setCustom(true)}
            label="Other amount"
          />
        </div>
        {custom ? (
          <div className="relative mt-4 max-w-56">
            <label htmlFor="budgetDollars" className="sr-only">
              Budget in US dollars
            </label>
            <span aria-hidden="true" className="absolute top-1/2 left-4 -translate-y-1/2 font-display text-xl text-ink-muted">
              $
            </span>
            <input
              id="budgetDollars"
              type="number"
              inputMode="numeric"
              min={MIN_BUDGET_DOLLARS}
              max={MAX_BUDGET_DOLLARS}
              step={1}
              autoFocus
              className={cn(inputClasses, "pl-9 font-display text-xl")}
              value={form.budgetDollars ?? ""}
              onChange={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                update("budgetDollars", Number.isFinite(n) ? n : null);
              }}
              aria-invalid={!!errors.budgetDollars}
            />
          </div>
        ) : null}
      </Question>

      <Question legend="Is that a hard limit?" error={errors.budgetIsHard}>
        <div className="grid gap-3 sm:grid-cols-2">
          <ChoiceCard
            type="radio"
            name="budgetIsHard"
            checked={form.budgetIsHard === true}
            onChange={() => update("budgetIsHard", true)}
            label="Hard limit"
            hint="Don’t plan anything above it."
          />
          <ChoiceCard
            type="radio"
            name="budgetIsHard"
            checked={form.budgetIsHard === false}
            onChange={() => update("budgetIsHard", false)}
            label="Some wiggle room"
            hint="I could stretch a little for the right trip."
          />
        </div>
      </Question>
    </div>
  );
}

export function VibeStep({ form, update, errors }: StepProps) {
  const full = form.atmospheres.length >= 3;
  return (
    <Question
      legend={<span className="sr-only">Vibes</span>}
      error={errors.atmospheres}
      hint={<span aria-live="polite">{form.atmospheres.length} of 3 picked</span>}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {ATMOSPHERES.map((a) => {
          const checked = form.atmospheres.includes(a.id);
          return (
            <ChoiceCard
              key={a.id}
              type="checkbox"
              name="atmospheres"
              checked={checked}
              disabled={full && !checked}
              onChange={() => update("atmospheres", toggle(form.atmospheres, a.id, 3))}
              icon={ATMOSPHERE_ICONS[a.id]}
              label={a.label}
              hint={a.hint}
            />
          );
        })}
      </div>
    </Question>
  );
}

export function ActivitiesStep({ form, update }: StepProps) {
  const [showAll, setShowAll] = useState(false);
  const suggested = ACTIVITIES.filter((a) =>
    a.atmospheres.some((m) => (form.atmospheres as readonly string[]).includes(m)),
  );
  const visible = showAll || suggested.length === 0 ? ACTIVITIES : suggested;
  const hiddenSelected = form.activities.filter((id) => !visible.some((a) => a.id === id));
  const full = form.activities.length >= 8;

  return (
    <Question
      legend={
        <span className="text-sm font-medium text-ink-muted">
          {showAll || suggested.length === 0 ? "All activities" : "Suggested for your vibe"}
        </span>
      }
    >
      <div className="flex flex-wrap gap-2">
        {[...visible, ...ACTIVITIES.filter((a) => hiddenSelected.includes(a.id))].map((a) => {
          const checked = form.activities.includes(a.id);
          return (
            <Chip
              key={a.id}
              name="activities"
              checked={checked}
              disabled={full && !checked}
              onChange={() => update("activities", toggle(form.activities, a.id, 8))}
              icon={ACTIVITY_ICONS[a.id]}
              label={a.label}
            />
          );
        })}
      </div>
      {suggested.length > 0 && !showAll ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mt-5 text-sm font-medium text-forest underline underline-offset-4"
        >
          Show all activities
        </button>
      ) : null}
    </Question>
  );
}

export function PaceStep({ form, update, errors }: StepProps) {
  return (
    <Question legend={<span className="sr-only">Pace</span>} error={errors.pace}>
      <div className="grid gap-3">
        {PACES.map((p) => (
          <ChoiceCard
            key={p.id}
            type="radio"
            name="pace"
            checked={form.pace === p.id}
            onChange={() => update("pace", p.id)}
            icon={PACE_ICONS[p.id]}
            label={p.label}
            hint={p.hint}
          />
        ))}
      </div>
    </Question>
  );
}

export function TransportStep({ form, update, errors }: StepProps) {
  const driving = form.transportModes.includes("drive");
  return (
    <div className="flex flex-col gap-10">
      <Question legend="Pick every option you’d be happy with" error={errors.transportModes}>
        <div className="grid gap-3 sm:grid-cols-3">
          {TRANSPORT_MODES.map((m) => (
            <ChoiceCard
              key={m.id}
              type="checkbox"
              name="transportModes"
              checked={form.transportModes.includes(m.id)}
              onChange={() => update("transportModes", toggle(form.transportModes, m.id))}
              icon={TRANSPORT_ICONS[m.id]}
              label={m.label}
              hint={m.hint}
            />
          ))}
        </div>
      </Question>

      {driving ? (
        <Question legend="Can you drive?" error={errors.driverRole} className="motion-safe:animate-[fade-up_.4s_ease-out]">
          <div className="grid gap-3 sm:grid-cols-3">
            {DRIVER_ROLES.map((r) => (
              <ChoiceCard
                key={r.id}
                type="radio"
                name="driverRole"
                checked={form.driverRole === r.id}
                onChange={() => update("driverRole", r.id)}
                label={r.label}
              />
            ))}
          </div>
        </Question>
      ) : null}

      <Question legend="Longest you’d travel each way" error={errors.maxTravelHours}>
        <Segmented
          name="maxTravelHours"
          value={form.maxTravelHours}
          onChange={(v) => update("maxTravelHours", v)}
          options={MAX_TRAVEL_HOURS}
        />
      </Question>
    </div>
  );
}

export function StayStep({ form, update, errors }: StepProps) {
  return (
    <div className="flex flex-col gap-10">
      <Question legend="Pick every kind you’d be happy with" error={errors.stayTypes}>
        <div className="grid gap-3 sm:grid-cols-2">
          {STAY_TYPES.map((s) => (
            <ChoiceCard
              key={s.id}
              type="checkbox"
              name="stayTypes"
              checked={form.stayTypes.includes(s.id)}
              onChange={() => update("stayTypes", toggle(form.stayTypes, s.id))}
              icon={STAY_ICONS[s.id]}
              label={s.label}
              hint={s.hint}
            />
          ))}
        </div>
      </Question>
      <Question legend="Sleeping arrangements" error={errors.rooming}>
        <div className="grid gap-3 sm:grid-cols-3">
          {ROOMING.map((r) => (
            <ChoiceCard
              key={r.id}
              type="radio"
              name="rooming"
              checked={form.rooming === r.id}
              onChange={() => update("rooming", r.id)}
              icon={ROOMING_ICONS[r.id]}
              label={r.label}
            />
          ))}
        </div>
      </Question>
    </div>
  );
}

export function NeedsStep({ form, update }: StepProps) {
  return (
    <div className="flex flex-col gap-10">
      <div className="flex items-start gap-3 rounded-2xl bg-ocean-soft/70 p-4 text-sm leading-relaxed text-ink">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ocean" />
        <p>
          The group only sees anonymous totals, like “1 vegan.” Never who it is. These are always treated as
          non-negotiable.
        </p>
      </div>

      <Question legend="Dietary needs">
        <div className="flex flex-wrap gap-2">
          {DIETARY.map((d) => (
            <Chip
              key={d.id}
              name="dietary"
              checked={form.dietary.includes(d.id)}
              onChange={() => update("dietary", toggle(form.dietary, d.id))}
              label={d.label}
            />
          ))}
        </div>
        <label htmlFor="dietaryNotes" className="mt-4 block text-sm text-ink-muted">
          Anything else about food?
        </label>
        <input
          id="dietaryNotes"
          className={cn(inputClasses, "mt-2")}
          value={form.dietaryNotes}
          onChange={(e) => update("dietaryNotes", e.target.value)}
          maxLength={200}
        />
      </Question>

      <Question legend="Accessibility">
        <div className="flex flex-wrap gap-2">
          {ACCESSIBILITY.map((a) => (
            <Chip
              key={a.id}
              name="accessibility"
              checked={form.accessibility.includes(a.id)}
              onChange={() => update("accessibility", toggle(form.accessibility, a.id))}
              icon={ACCESSIBILITY_ICON[a.id]}
              label={a.label}
            />
          ))}
        </div>
        <label htmlFor="accessibilityNotes" className="mt-4 block text-sm text-ink-muted">
          Anything else we should know?
        </label>
        <input
          id="accessibilityNotes"
          className={cn(inputClasses, "mt-2")}
          value={form.accessibilityNotes}
          onChange={(e) => update("accessibilityNotes", e.target.value)}
          maxLength={200}
        />
      </Question>
    </div>
  );
}

export function PrioritiesStep({ form, update }: StepProps) {
  const candidates = nonNegotiableCandidates(form);
  const selected = new Set(normalizeNonNegotiables(form));
  return (
    <div className="flex flex-col gap-10">
      <Question legend="If you had to choose…">
        <div className="flex flex-col gap-4">
          {TRADEOFFS.map((t) => (
            <div key={t.id} className="max-w-xl">
              <span className="sr-only">
                {t.left} or {t.right}
              </span>
              <Segmented
                fullWidth
                name={t.id}
                value={form.tradeoffs[t.id]}
                onChange={(v) => update("tradeoffs", { ...form.tradeoffs, [t.id]: v })}
                options={[
                  { id: -1, label: t.left },
                  { id: 0, label: "Either" },
                  { id: 1, label: t.right },
                ]}
              />
            </div>
          ))}
        </div>
      </Question>

      <Question
        legend="Which of these are non-negotiable?"
        hint="We’ll never quietly trade these away. Everything else is flexible."
      >
        {candidates.length === 0 ? (
          <p className="text-sm text-ink-muted">Nothing from your answers needs to be locked in.</p>
        ) : (
          <div className="grid gap-2">
            {candidates.map((c) => {
              const checked = selected.has(c.id);
              return (
                <label
                  key={c.id}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors",
                    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-forest",
                    checked ? "border-forest/50 bg-forest-soft/50" : "border-line bg-white/60",
                    c.locked ? "cursor-default" : "cursor-pointer hover:border-ink/25",
                  )}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    disabled={c.locked}
                    onChange={() => update("nonNegotiables", toggle(normalizeNonNegotiables(form), c.id))}
                  />
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-5 place-items-center rounded-md border-2",
                      checked ? "border-forest bg-forest text-ivory" : "border-line bg-white",
                    )}
                  >
                    {checked ? <Check className="size-3" strokeWidth={3} /> : null}
                  </span>
                  <span className="flex-1 text-sm font-medium">{c.label}</span>
                  {c.locked ? (
                    <span className="inline-flex items-center gap-1 text-xs text-ink-faint">
                      <Lock aria-hidden="true" className="size-3" /> Always protected
                    </span>
                  ) : null}
                </label>
              );
            })}
          </div>
        )}
      </Question>

      <div className="flex flex-col gap-2">
        <label htmlFor="notes" className="text-sm font-medium">
          Anything else for planning? <span className="font-normal text-ink-faint">(optional, private)</span>
        </label>
        <textarea
          id="notes"
          className={textareaClasses}
          value={form.notes}
          onChange={(e) => update("notes", e.target.value)}
          maxLength={300}
          placeholder="Birthday on Saturday, first trip without parents, want one fancy dinner…"
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

function list(values: string[], empty = "None") {
  return values.length ? values.join(", ") : empty;
}

export function summarize(step: StepId, form: CheckInForm, trip: TripContext): string {
  switch (step) {
    case "from":
      return form.departureCity || "Not set";
    case "destination":
      if (trip.destinationMode === "known") {
        return form.openToAlternatives === null
          ? "Not answered"
          : form.openToAlternatives
            ? `${trip.destination}, open to ideas`
            : `Set on ${trip.destination}`;
      }
      return [
        list(form.landscapes.map((id) => labelOf(LANDSCAPES, id)), "Open to anything"),
        form.wishlist && `Wishlist: ${form.wishlist}`,
        form.avoid && `Avoid: ${form.avoid}`,
      ]
        .filter(Boolean)
        .join(" · ");
    case "dates": {
      const nights = `${form.nights} ${form.nights === 1 ? "night" : "nights"}`;
      if (form.dateFlexibility === "unsure") return `Dates TBD · ${nights}`;
      if (form.dateFlexibility === "fixed") return `${form.startDate || "?"} → ${form.endDate || "?"}`;
      if (form.dateFlexibility === "flexible") return `${nights} between ${form.startDate || "?"} and ${form.endDate || "?"}`;
      return "Not set";
    }
    case "budget":
      return form.budgetDollars === null
        ? "Not set"
        : `$${form.budgetDollars.toLocaleString("en-US")} · ${form.budgetIsHard ? "hard limit" : "some wiggle room"} (private)`;
    case "vibe":
      return list(form.atmospheres.map((id) => labelOf(ATMOSPHERES, id)), "Not set");
    case "activities":
      return list(form.activities.map((id) => labelOf(ACTIVITIES, id)), "Open to anything");
    case "pace":
      return form.pace ? labelOf(PACES, form.pace) : "Not set";
    case "transport":
      return [
        list(form.transportModes.map((id) => labelOf(TRANSPORT_MODES, id)), "Not set"),
        form.transportModes.includes("drive") && form.driverRole && labelOf(DRIVER_ROLES, form.driverRole),
        form.maxTravelHours !== null && labelOf(MAX_TRAVEL_HOURS, form.maxTravelHours),
      ]
        .filter(Boolean)
        .join(" · ");
    case "stay":
      return [
        list(form.stayTypes.map((id) => labelOf(STAY_TYPES, id)), "Not set"),
        form.rooming && labelOf(ROOMING, form.rooming),
      ]
        .filter(Boolean)
        .join(" · ");
    case "needs":
      return list(
        [
          ...form.dietary.map((id) => labelOf(DIETARY, id)),
          ...form.accessibility.map((id) => labelOf(ACCESSIBILITY, id)),
          ...(form.dietaryNotes || form.accessibilityNotes ? ["notes added"] : []),
        ],
        "Nothing to plan around",
      );
    case "priorities": {
      const labels = nonNegotiableCandidates(form)
        .filter((c) => normalizeNonNegotiables(form).includes(c.id))
        .map((c) => c.label);
      return `Non-negotiable: ${list(labels)}`;
    }
    case "review":
      return "";
  }
}
