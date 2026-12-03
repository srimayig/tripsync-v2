"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { memberLandingPath } from "@/domain/trip/stage";
import { requireUser } from "@/server/auth";
import { getMyCheckinProgress } from "@/server/checkins";
import { userMessage } from "@/server/errors";
import { acceptInvitation, invitationTokenSchema } from "@/server/invitations";

export type JoinState = { error?: string };

/**
 * Joins the trip (idempotent for existing members), then sends the traveler
 * to their check-in (new or resumed) or, if they've already submitted it,
 * to Trip HQ.
 */
export async function joinTripAction(token: string): Promise<JoinState> {
  if (!invitationTokenSchema.safeParse(token).success) return { error: "This invite link isn’t valid." };
  const user = await requireUser(`/invite/${token}`);

  let destination: string;
  try {
    const tripId = await acceptInvitation(token);
    const { status } = await getMyCheckinProgress(tripId, user.id);
    destination = memberLandingPath(tripId, status);
  } catch (error) {
    console.error(error);
    return { error: userMessage(error, "We couldn’t add you to this trip. Please try again.") };
  }

  revalidatePath("/trips");
  redirect(destination);
}
