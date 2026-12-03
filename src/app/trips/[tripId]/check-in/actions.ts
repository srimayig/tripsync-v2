"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { CheckInForm } from "@/domain/checkin/schema";
import { requireUser } from "@/server/auth";
import { saveDraft, submitCheckin } from "@/server/checkins";
import { userMessage } from "@/server/errors";
import { getTripForMember, tripIdSchema } from "@/server/trips";

// Server Actions are public HTTP endpoints: every argument is untrusted and
// re-validated here, and every write runs as the signed-in user under RLS.

export async function saveCheckinDraft(tripId: string, form: unknown, step: unknown) {
  if (!tripIdSchema.safeParse(tripId).success) return { saved: false };
  const user = await requireUser(`/trips/${tripId}/check-in`);
  try {
    return await saveDraft(tripId, user.id, form, step);
  } catch (error) {
    console.error(error);
    return { saved: false, error: userMessage(error, "Couldn’t save your progress.") };
  }
}

export type SubmitCheckinResult =
  | { ok: false; error?: string; fieldErrors?: Partial<Record<keyof CheckInForm, string>> }
  | undefined;

export async function submitCheckinAction(tripId: string, form: unknown): Promise<SubmitCheckinResult> {
  if (!tripIdSchema.safeParse(tripId).success) return { ok: false, error: "Trip not found." };
  const user = await requireUser(`/trips/${tripId}/check-in`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) return { ok: false, error: "You’re not a member of this trip." };

  try {
    const result = await submitCheckin(tripId, user.id, form, { destinationMode: trip.destinationMode });
    if (!result.ok) return { ok: false, fieldErrors: result.fieldErrors };
  } catch (error) {
    console.error(error);
    return { ok: false, error: userMessage(error, "We couldn’t submit your check-in. Please try again.") };
  }

  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/trips");
  redirect(`/trips/${tripId}?checked-in=1`);
}
