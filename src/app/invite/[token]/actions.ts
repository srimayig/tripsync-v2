"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { getMyCheckin } from "@/server/checkins";
import { userMessage } from "@/server/errors";
import { acceptInvitation, invitationTokenSchema } from "@/server/invitations";

export type JoinState = { error?: string };

export async function joinTripAction(token: string): Promise<JoinState> {
  if (!invitationTokenSchema.safeParse(token).success) return { error: "This invite link isn’t valid." };
  const user = await requireUser(`/invite/${token}`);

  let tripId: string;
  let alreadyCheckedIn = false;
  try {
    tripId = await acceptInvitation(token);
    alreadyCheckedIn = (await getMyCheckin(tripId, user.id)).status === "submitted";
  } catch (error) {
    console.error(error);
    return { error: userMessage(error, "We couldn’t add you to this trip. Please try again.") };
  }

  revalidatePath("/trips");
  redirect(alreadyCheckedIn ? `/trips/${tripId}` : `/trips/${tripId}/check-in`);
}
