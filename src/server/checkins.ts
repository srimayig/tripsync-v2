import "server-only";
import { z } from "zod";
import {
  createSubmissionSchema,
  parseDraft,
  splitSubmission,
  toReusablePreferences,
  type CheckInContext,
  type CheckInForm,
} from "@/domain/checkin/schema";
import { STEPS, isStepId, type StepId } from "@/domain/checkin/steps";
import type { CheckinStatus } from "@/domain/trip/stage";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { UserFacingError } from "./errors";

const checkinRow = z.object({
  status: z.enum(["draft", "submitted"]),
  answers: z.unknown(),
  current_step: z.string().nullable(),
  budget_max_cents: z.number().int().nullable(),
  budget_is_hard: z.boolean().nullable(),
});

export type MyCheckin = { status: CheckinStatus; form: CheckInForm; step: StepId | null; fromPreferences: boolean };

/**
 * The current user's check-in for a trip, merged into one form state.
 * A brand-new check-in is prefilled from saved traveler preferences.
 */
export async function getMyCheckin(tripId: string, userId: string): Promise<MyCheckin> {
  const supabase = await createSupabaseServerClient();
  const [{ data, error }, { data: prefs }] = await Promise.all([
    supabase
      .from("trip_checkins")
      .select("status, answers, current_step, budget_max_cents, budget_is_hard")
      .eq("trip_id", tripId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.from("traveler_preferences").select("preferences").eq("user_id", userId).maybeSingle(),
  ]);
  if (error) throw new Error(`Failed to load check-in: ${error.message}`);

  if (!data) {
    const hasPrefs = !!prefs && Object.keys(prefs.preferences ?? {}).length > 0;
    return {
      status: "not_started",
      form: parseDraft(hasPrefs ? prefs.preferences : {}),
      step: null,
      fromPreferences: hasPrefs,
    };
  }

  const row = checkinRow.parse(data);
  const form = parseDraft({
    ...(typeof row.answers === "object" && row.answers !== null ? row.answers : {}),
    budgetDollars: row.budget_max_cents !== null ? Math.round(row.budget_max_cents / 100) : null,
    budgetIsHard: row.budget_is_hard,
  });
  return {
    status: row.status,
    form,
    step: isStepId(row.current_step) ? row.current_step : null,
    fromPreferences: false,
  };
}

export type CheckinProgress = {
  status: CheckinStatus;
  /** 1-based position of the saved step for a draft, otherwise null. */
  progress: { stepNumber: number; totalSteps: number } | null;
};

/**
 * Just the current user's check-in status and saved step, for routing and
 * prompts. RLS limits trip_checkins to the caller's own row.
 */
export async function getMyCheckinProgress(tripId: string, userId: string): Promise<CheckinProgress> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("trip_checkins")
    .select("status, current_step")
    .eq("trip_id", tripId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load check-in status: ${error.message}`);
  if (!data) return { status: "not_started", progress: null };
  const row = checkinRow.pick({ status: true, current_step: true }).parse(data);
  const index = isStepId(row.current_step) ? STEPS.findIndex((s) => s.id === row.current_step) : -1;
  return {
    status: row.status,
    progress: row.status === "draft" && index >= 0 ? { stepNumber: index + 1, totalSteps: STEPS.length } : null,
  };
}

async function writeCheckin(
  tripId: string,
  userId: string,
  values: {
    status: "draft" | "submitted";
    answers: Record<string, unknown>;
    current_step: string | null;
    budget_max_cents: number | null;
    budget_is_hard: boolean | null;
    submitted_at: string | null;
  },
) {
  const supabase = await createSupabaseServerClient();
  // Update first; insert if there was nothing to update. user_id comes from
  // the column default (auth.uid()), never from the client.
  const { data: updated, error: updateError } = await supabase
    .from("trip_checkins")
    .update(values)
    .eq("trip_id", tripId)
    .eq("user_id", userId)
    .select("trip_id");
  if (updateError) throw new Error(`Failed to save check-in: ${updateError.message}`);
  if (updated && updated.length > 0) return;

  const { error: insertError } = await supabase.from("trip_checkins").insert({ trip_id: tripId, ...values });
  if (insertError) {
    if (insertError.code === "23503") throw new UserFacingError("You’re not a member of this trip.");
    throw new Error(`Failed to save check-in: ${insertError.message}`);
  }
}

function draftAnswers(form: CheckInForm) {
  const { budgetDollars, budgetIsHard, rememberPreferences, ...answers } = form;
  void rememberPreferences;
  return { answers, budgetDollars, budgetIsHard };
}

/**
 * Saves unfinished progress. A check-in that was already submitted is left
 * untouched until it is re-submitted, so the group never sees half-edited data.
 */
export async function saveDraft(tripId: string, userId: string, input: unknown, step: unknown) {
  const form = parseDraft(input);
  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("trip_checkins")
    .select("status")
    .eq("trip_id", tripId)
    .eq("user_id", userId)
    .maybeSingle();
  if (existing?.status === "submitted") return { saved: false as const };

  const { answers, budgetDollars, budgetIsHard } = draftAnswers(form);
  await writeCheckin(tripId, userId, {
    status: "draft",
    answers: { ...answers, rememberPreferences: form.rememberPreferences },
    current_step: isStepId(step) ? step : null,
    budget_max_cents: budgetDollars !== null ? budgetDollars * 100 : null,
    budget_is_hard: budgetIsHard,
    submitted_at: null,
  });
  return { saved: true as const };
}

export type SubmitResult = { ok: true } | { ok: false; fieldErrors: Partial<Record<keyof CheckInForm, string>> };

export async function submitCheckin(
  tripId: string,
  userId: string,
  input: unknown,
  ctx: CheckInContext,
): Promise<SubmitResult> {
  const parsed = createSubmissionSchema(ctx).safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<keyof CheckInForm, string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof CheckInForm | undefined;
      if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors };
  }

  const { answers, budget } = splitSubmission(parsed.data);
  await writeCheckin(tripId, userId, {
    status: "submitted",
    answers,
    current_step: null,
    budget_max_cents: budget.maxPerPersonCents,
    budget_is_hard: budget.isHard,
    submitted_at: new Date().toISOString(),
  });

  if (parsed.data.rememberPreferences) {
    await savePreferences(userId, toReusablePreferences(parsed.data));
  }
  return { ok: true };
}

async function savePreferences(userId: string, preferences: Record<string, unknown>) {
  const supabase = await createSupabaseServerClient();
  const { data: updated, error } = await supabase
    .from("traveler_preferences")
    .update({ preferences })
    .eq("user_id", userId)
    .select("user_id");
  if (error) throw new Error(`Failed to save preferences: ${error.message}`);
  if (updated && updated.length > 0) return;
  const { error: insertError } = await supabase.from("traveler_preferences").insert({ preferences });
  if (insertError) throw new Error(`Failed to save preferences: ${insertError.message}`);
}

/** Whether the user has saved a travel style for prefilling future check-ins (own row only, via RLS). */
export async function hasSavedPreferences(userId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("traveler_preferences").select("preferences").eq("user_id", userId).maybeSingle();
  return !!data && Object.keys((data.preferences as Record<string, unknown> | null) ?? {}).length > 0;
}
