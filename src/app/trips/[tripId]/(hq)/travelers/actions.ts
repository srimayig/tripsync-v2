"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/server/auth";
import { userMessage } from "@/server/errors";
import { createInvitation, getActiveInvitation, resetInvitation } from "@/server/invitations";
import { getTripForMember, tripIdSchema } from "@/server/trips";

export type InviteActionState = { error?: string };

async function authorizeOrganizer(tripId: string) {
  if (!tripIdSchema.safeParse(tripId).success) return null;
  const user = await requireUser(`/trips/${tripId}/travelers`);
  const trip = await getTripForMember(tripId, user.id);
  // UX check only; RLS independently restricts invitations to organizers.
  return trip?.role === "organizer" ? trip : null;
}

export async function createInviteAction(tripId: string): Promise<InviteActionState> {
  if (!(await authorizeOrganizer(tripId))) return { error: "Only the organizer can create invite links." };
  try {
    if (!(await getActiveInvitation(tripId))) await createInvitation(tripId);
  } catch (error) {
    console.error(error);
    return { error: userMessage(error, "Couldn’t create an invite link.") };
  }
  refresh();
  return {};
}

export async function resetInviteAction(tripId: string): Promise<InviteActionState> {
  if (!(await authorizeOrganizer(tripId))) return { error: "Only the organizer can reset invite links." };
  try {
    await resetInvitation(tripId);
  } catch (error) {
    console.error(error);
    return { error: userMessage(error, "Couldn’t reset the invite link.") };
  }
  refresh();
  return {};
}
