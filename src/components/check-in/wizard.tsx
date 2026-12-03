"use client";

import { ArrowLeft, ArrowRight, Check, CloudCheck, CloudOff, LoaderCircle, Pencil, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form";
import type { CheckInForm } from "@/domain/checkin/schema";
import { CHAPTERS, STEPS, firstInvalidStep, validateStep, type FieldErrors, type StepId } from "@/domain/checkin/steps";
import type { CheckinStatus } from "@/domain/trip/stage";
import { cn } from "@/lib/cn";
import {
  ActivitiesStep,
  BudgetStep,
  DatesStep,
  DestinationStep,
  FromStep,
  NeedsStep,
  PaceStep,
  PrioritiesStep,
  STEP_COPY,
  StayStep,
  TransportStep,
  VibeStep,
  summarize,
  type StepProps,
  type TripContext,
} from "./step-views";

const VIEWS: Record<Exclude<StepId, "review">, (props: StepProps) => React.ReactNode> = {
  from: FromStep,
  destination: DestinationStep,
  dates: DatesStep,
  budget: BudgetStep,
  vibe: VibeStep,
  activities: ActivitiesStep,
  pace: PaceStep,
  transport: TransportStep,
  stay: StayStep,
  needs: NeedsStep,
  priorities: PrioritiesStep,
};

type SaveState = "idle" | "saving" | "saved" | "error";

export type SaveDraftFn = (form: CheckInForm, step: StepId) => Promise<{ saved: boolean }>;
/** Resolves only on failure; on success the server redirects. */
export type SubmitFn = (
  form: CheckInForm,
) => Promise<{ ok: false; error?: string; fieldErrors?: FieldErrors } | undefined>;

export function CheckInWizard({
  trip,
  initialForm,
  initialStep,
  status,
  fromPreferences,
  saveDraft,
  submit,
}: {
  trip: TripContext;
  saveDraft: SaveDraftFn;
  submit: SubmitFn;
  initialForm: CheckInForm;
  initialStep: StepId | null;
  status: CheckinStatus;
  fromPreferences: boolean;
}) {
  const ctx = { destinationMode: trip.destinationMode };
  const alreadySubmitted = status === "submitted";

  const [form, setForm] = useState(initialForm);
  const [index, setIndex] = useState(() => {
    if (alreadySubmitted) return STEPS.length - 1;
    const i = STEPS.findIndex((s) => s.id === initialStep);
    return i >= 0 ? i : 0;
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [returnToReview, setReturnToReview] = useState(false);
  const [submitting, startSubmit] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const step = STEPS[index];
  const isReview = step.id === "review";

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [index]);

  function update<K extends keyof CheckInForm>(key: K, value: CheckInForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  }

  async function persist(next: CheckInForm, nextStep: StepId) {
    // A submitted check-in only changes when it is re-submitted.
    if (alreadySubmitted) return;
    setSaveState("saving");
    try {
      const result = await saveDraft(next, nextStep);
      setSaveState(result.saved ? "saved" : "error");
    } catch {
      setSaveState("error");
    }
  }

  function goTo(target: number) {
    setIndex(target);
    void persist(form, STEPS[target].id);
  }

  function onContinue(event?: FormEvent) {
    event?.preventDefault();
    const stepErrors = validateStep(step.id, form, ctx);
    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[role=alert]")?.scrollIntoView({ block: "center" }));
      return;
    }
    setErrors({});
    if (returnToReview) {
      setReturnToReview(false);
      goTo(STEPS.length - 1);
    } else {
      goTo(index + 1);
    }
  }

  function edit(stepId: StepId) {
    setReturnToReview(true);
    setIndex(STEPS.findIndex((s) => s.id === stepId));
  }

  function onSubmit() {
    setSubmitError(null);
    const invalid = firstInvalidStep(form, ctx);
    if (invalid) {
      setErrors(validateStep(invalid, form, ctx));
      edit(invalid);
      return;
    }
    startSubmit(async () => {
      const result = await submit(form);
      // On success the action redirects, so only failures return here.
      if (result && !result.ok) {
        if (result.fieldErrors && Object.keys(result.fieldErrors).length > 0) {
          const target = firstInvalidStep(form, ctx) ?? "from";
          setErrors(result.fieldErrors);
          edit(target);
        }
        setSubmitError(result.error ?? "Some answers need another look.");
      }
    });
  }

  const chapterIndex = CHAPTERS.findIndex((c) => c.id === step.chapter);
  const copy = STEP_COPY[step.id];
  const View = isReview ? null : VIEWS[step.id];

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-ivory">
      {/* Progress */}
      <div className="sticky top-16 z-30 border-b border-line/60 bg-ivory/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-5 py-3 sm:px-8">
          <Link
            href={`/trips/${trip.id}`}
            className="hidden shrink-0 truncate text-sm font-medium text-ink-muted hover:text-ink sm:block sm:max-w-40"
          >
            {trip.name}
          </Link>
          <ol className="flex flex-1 gap-1.5" aria-label="Check-in progress">
            {CHAPTERS.map((c, i) => {
              const stepsInChapter = STEPS.filter((s) => s.chapter === c.id);
              const done = stepsInChapter.filter((s) => STEPS.indexOf(s) < index).length;
              const fill = i < chapterIndex ? 1 : i > chapterIndex ? 0 : (done + 0.5) / stepsInChapter.length;
              return (
                <li key={c.id} className="flex-1">
                  <span className="sr-only">
                    {c.label}: {i < chapterIndex ? "done" : i === chapterIndex ? "current" : "upcoming"}
                  </span>
                  <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-linen">
                    <span
                      className="block h-full rounded-full bg-forest transition-[width] duration-500 ease-out-soft"
                      style={{ width: `${Math.min(1, fill) * 100}%` }}
                    />
                  </span>
                </li>
              );
            })}
          </ol>
          <SaveIndicator state={alreadySubmitted ? "idle" : saveState} />
        </div>
      </div>

      <form onSubmit={onContinue} noValidate className="mx-auto max-w-3xl px-5 pt-10 pb-40 sm:px-8 md:pt-14">
        <p className="text-xs font-semibold tracking-[0.18em] text-terracotta-ink uppercase">
          {CHAPTERS[chapterIndex].label}
          <span className="text-ink-faint">
            {" "}
            · {index + 1} of {STEPS.length}
          </span>
        </p>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="mt-3 font-display text-3xl leading-tight font-medium tracking-tight text-balance outline-none sm:text-4xl"
        >
          {copy.title(trip)}
        </h1>
        {copy.lede ? <p className="mt-3 text-lg text-ink-muted">{copy.lede}</p> : null}

        {index === 0 && fromPreferences ? (
          <div className="mt-6">
            <Alert tone="info">
              <span className="inline-flex items-center gap-2">
                <Sparkles aria-hidden="true" className="size-4" />
                We filled in your usual preferences from last time. Change anything that’s different.
              </span>
            </Alert>
          </div>
        ) : null}
        {alreadySubmitted && !isReview ? (
          <div className="mt-6">
            <Alert tone="info">You’ve already checked in. Changes are saved when you re-submit.</Alert>
          </div>
        ) : null}

        <div key={step.id} className="mt-10 motion-safe:animate-[fade-up_.45s_var(--ease-out-soft)]">
          {View ? (
            <View form={form} update={update} errors={errors} trip={trip} />
          ) : (
            <Review form={form} trip={trip} onEdit={edit} update={update} alreadySubmitted={alreadySubmitted} />
          )}
        </div>

        {submitError ? (
          <div className="mt-8">
            <Alert>{submitError}</Alert>
          </div>
        ) : null}

        {/* Navigation */}
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line/60 bg-ivory/95 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
            <Button
              variant="ghost"
              onClick={() => (returnToReview ? goTo(STEPS.length - 1) : goTo(index - 1))}
              disabled={index === 0 || submitting}
              className={cn(index === 0 && "invisible")}
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              {returnToReview ? "Back to review" : "Back"}
            </Button>
            {isReview ? (
              <Button size="lg" onClick={onSubmit} disabled={submitting}>
                {submitting ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Check aria-hidden="true" className="size-4" />}
                {alreadySubmitted ? "Save changes" : "Submit check-in"}
              </Button>
            ) : (
              <Button type="submit" size="lg">
                {returnToReview ? "Done" : "Continue"}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  return (
    <span aria-live="polite" className="flex w-20 shrink-0 items-center justify-end gap-1.5 text-xs text-ink-faint">
      {state === "saving" ? (
        <>
          <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> Saving
        </>
      ) : state === "saved" ? (
        <>
          <CloudCheck aria-hidden="true" className="size-3.5" /> Saved
        </>
      ) : state === "error" ? (
        <span className="flex items-center gap-1.5 text-terracotta-ink">
          <CloudOff aria-hidden="true" className="size-3.5" /> Not saved
        </span>
      ) : null}
    </span>
  );
}

function Review({
  form,
  trip,
  onEdit,
  update,
  alreadySubmitted,
}: {
  form: CheckInForm;
  trip: TripContext;
  onEdit: (step: StepId) => void;
  update: StepProps["update"];
  alreadySubmitted: boolean;
}) {
  return (
    <div className="flex flex-col gap-8">
      <dl className="divide-y divide-line border-y border-line">
        {STEPS.filter((s) => s.id !== "review").map((s) => (
          <div key={s.id} className="flex items-start gap-4 py-4">
            <div className="min-w-0 flex-1">
              <dt className="text-sm text-ink-muted">{STEP_COPY[s.id].title(trip)}</dt>
              <dd className="mt-1 font-medium break-words text-ink">{summarize(s.id, form, trip)}</dd>
            </div>
            <button
              type="button"
              onClick={() => onEdit(s.id)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-forest hover:bg-forest-soft"
            >
              <Pencil aria-hidden="true" className="size-3.5" />
              Edit<span className="sr-only"> {STEP_COPY[s.id].title(trip)}</span>
            </button>
          </div>
        ))}
      </dl>

      <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-sand/70 p-4 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-forest">
        <input
          type="checkbox"
          checked={form.rememberPreferences}
          onChange={(e) => update("rememberPreferences", e.target.checked)}
          className="mt-1 size-4 accent-forest"
        />
        <span>
          <span className="block font-medium">Remember my travel style for next time</span>
          <span className="mt-0.5 block text-sm text-ink-muted">
            Saves your home city, vibe, pace, transport, stay and needs. Not your budget, dates or destination.
          </span>
        </span>
      </label>

      {!alreadySubmitted ? (
        <p className="text-sm text-ink-muted">
          After you submit, the group sees that you’ve checked in. Your budget and personal needs stay private.
        </p>
      ) : null}
    </div>
  );
}
