"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { LINK_ERROR_COPY, inspirationInput, parseInspirationLink } from "@/domain/inspiration/links";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth";
import { tripIdSchema } from "@/server/trips";

/**
 * The inspiration board. Links are validated and normalized here and never
 * fetched (no previews, so no server-side request to an arbitrary URL). RLS
 * makes members add as themselves and edit or remove only their own items.
 */

export type InspirationState = { error?: string; done?: boolean; fieldErrors?: Partial<Record<"url" | "title" | "note" | "place", string>> };

export async function addInspirationAction(tripId: string, _prev: InspirationState, form: FormData): Promise<InspirationState> {
  if (!tripIdSchema.safeParse(tripId).success) return { error: "That request wasn’t valid." };
  const user = await requireUser(`/trips/${tripId}/inspiration`);
  const text = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" && v.trim() ? v.trim() : null;
  };
  const parsed = inspirationInput.safeParse({ url: text("url") ?? "", title: text("title"), note: text("note"), place: text("place") });
  if (!parsed.success) return { error: "Some details are too long. Shorten them and try again." };
  const link = parseInspirationLink(parsed.data.url);
  if (!link.ok) return { fieldErrors: { url: LINK_ERROR_COPY[link.error] } };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("inspiration_items").insert({
    trip_id: tripId,
    added_by: user.id,
    url: link.link.url,
    url_key: link.link.urlKey,
    platform: link.link.platform,
    title: parsed.data.title,
    note: parsed.data.note,
    place: parsed.data.place,
  });
  if (error?.code === "23505") return { fieldErrors: { url: "Someone already added this link." } };
  if (error) {
    console.error("inspiration insert failed", error.code);
    return { error: "Couldn’t add that. Try again." };
  }
  refresh();
  return { done: true };
}

const ids = (tripId: string, itemId: string) => tripIdSchema.safeParse(tripId).success && z.uuid().safeParse(itemId).success;

export async function removeInspirationAction(tripId: string, itemId: string): Promise<{ error?: string }> {
  if (!ids(tripId, itemId)) return { error: "That request wasn’t valid." };
  const user = await requireUser(`/trips/${tripId}/inspiration`);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("inspiration_items").delete().eq("id", itemId).eq("trip_id", tripId).eq("added_by", user.id);
  if (error) return { error: "Couldn’t remove that. Try again." };
  refresh();
  return {};
}

export async function toggleInterestAction(tripId: string, itemId: string, interested: boolean): Promise<{ error?: string }> {
  if (!ids(tripId, itemId) || typeof interested !== "boolean") return { error: "That request wasn’t valid." };
  const user = await requireUser(`/trips/${tripId}/inspiration`);
  const supabase = await createSupabaseServerClient();
  const { error } = interested
    ? await supabase.from("inspiration_interest").upsert({ item_id: itemId, trip_id: tripId, user_id: user.id }, { onConflict: "item_id,user_id", ignoreDuplicates: true })
    : await supabase.from("inspiration_interest").delete().eq("item_id", itemId).eq("user_id", user.id);
  if (error) return { error: "Couldn’t save that. Try again." };
  refresh();
  return {};
}

export async function setPlanningUseAction(tripId: string, itemId: string, use: boolean): Promise<{ error?: string }> {
  if (!ids(tripId, itemId) || typeof use !== "boolean") return { error: "That request wasn’t valid." };
  const user = await requireUser(`/trips/${tripId}/inspiration`);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("inspiration_items")
    .update({ use_in_planning: use })
    .eq("id", itemId)
    .eq("trip_id", tripId)
    .eq("added_by", user.id);
  if (error) return { error: "Couldn’t save that. Try again." };
  refresh();
  return {};
}
