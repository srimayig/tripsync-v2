import "server-only";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { UserFacingError } from "./errors";

export const invitationTokenSchema = z.string().regex(/^[0-9a-f]{64}$/);

const invitationRow = z.object({
  id: z.uuid(),
  token: invitationTokenSchema,
  expires_at: z.string(),
  max_uses: z.number().int(),
  use_count: z.number().int(),
  revoked_at: z.string().nullable(),
});

export type Invitation = { id: string; token: string; expiresAt: string; usesLeft: number };

function isActive(row: z.infer<typeof invitationRow>) {
  return !row.revoked_at && Date.parse(row.expires_at) > Date.now() && row.use_count < row.max_uses;
}

function toInvitation(row: z.infer<typeof invitationRow>): Invitation {
  return { id: row.id, token: row.token, expiresAt: row.expires_at, usesLeft: row.max_uses - row.use_count };
}

/** The newest usable invitation for a trip. RLS limits this to organizers. */
export async function getActiveInvitation(tripId: string): Promise<Invitation | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("trip_invitations")
    .select("id, token, expires_at, max_uses, use_count, revoked_at")
    .eq("trip_id", tripId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw new Error(`Failed to load invitation: ${error.message}`);
  const active = z.array(invitationRow).parse(data).find(isActive);
  return active ? toInvitation(active) : null;
}

export async function createInvitation(tripId: string): Promise<Invitation> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("trip_invitations")
    .insert({ trip_id: tripId })
    .select("id, token, expires_at, max_uses, use_count, revoked_at")
    .single();
  if (error) {
    if (error.code === "42501") throw new UserFacingError("Only the trip organizer can create invite links.");
    throw new Error(`Failed to create invitation: ${error.message}`);
  }
  return toInvitation(invitationRow.parse(data));
}

/** Returns the active link, creating one if none is usable. */
export async function ensureInvitation(tripId: string): Promise<Invitation> {
  return (await getActiveInvitation(tripId)) ?? createInvitation(tripId);
}

/** Revokes every active link for the trip and issues a fresh one. */
export async function resetInvitation(tripId: string): Promise<Invitation> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("trip_invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("trip_id", tripId)
    .is("revoked_at", null);
  if (error) throw new Error(`Failed to revoke invitations: ${error.message}`);
  return createInvitation(tripId);
}

export type InvitationPreview =
  | { status: "valid"; tripName: string; organizerName: string; memberCount: number }
  | { status: "invalid" | "expired" | "revoked" | "exhausted" };

const previewRow = z.object({
  status: z.enum(["valid", "invalid", "expired", "revoked", "exhausted"]),
  trip_name: z.string().nullable(),
  organizer_name: z.string().nullable(),
  member_count: z.number().int().nullable(),
});

/** Works signed in or out; reveals trip details only for a valid link. */
export async function previewInvitation(token: string): Promise<InvitationPreview> {
  if (!invitationTokenSchema.safeParse(token).success) return { status: "invalid" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_trip_invitation_preview", { p_token: token });
  if (error) throw new Error(`Failed to load invitation: ${error.message}`);
  const row = previewRow.parse(Array.isArray(data) ? data[0] : data);
  if (row.status !== "valid") return { status: row.status };
  return {
    status: "valid",
    tripName: row.trip_name ?? "A group trip",
    organizerName: row.organizer_name ?? "Your organizer",
    memberCount: row.member_count ?? 1,
  };
}

const ACCEPT_ERRORS: Record<string, string> = {
  invitation_invalid: "This invite link isn’t valid. Ask your organizer for a new one.",
  invitation_revoked: "This invite link was turned off. Ask your organizer for a new one.",
  invitation_expired: "This invite link has expired. Ask your organizer for a new one.",
  invitation_exhausted: "This invite link has been used too many times. Ask your organizer for a new one.",
  trip_full: "This trip is full.",
};

/** Joins the current user to the trip. Idempotent for existing members. */
export async function acceptInvitation(token: string): Promise<string> {
  if (!invitationTokenSchema.safeParse(token).success) {
    throw new UserFacingError(ACCEPT_ERRORS.invitation_invalid);
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("accept_trip_invitation", { p_token: token });
  if (error) {
    const known = Object.keys(ACCEPT_ERRORS).find((k) => error.message.includes(k));
    if (known) throw new UserFacingError(ACCEPT_ERRORS[known]);
    throw new Error(`Failed to join trip: ${error.message}`);
  }
  return z.uuid().parse(data);
}
