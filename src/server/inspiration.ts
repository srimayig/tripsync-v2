import "server-only";
import { cache } from "react";
import type { Platform } from "@/domain/inspiration/links";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * The trip's shared inspiration board, read as the signed-in member (RLS).
 * Links are stored as given and never fetched: no previews, no scraping.
 */

export type InspirationItem = {
  id: string;
  url: string;
  platform: Platform;
  title: string | null;
  note: string | null;
  place: string | null;
  useInPlanning: boolean;
  addedBy: string;
  createdAt: string;
  interested: number;
  meInterested: boolean;
};

function missing(error: { code?: string } | null) {
  return Boolean(error && ["42P01", "PGRST205", "42703"].includes(error.code ?? ""));
}

/** null when the collaboration migration isn't applied yet. */
export const getInspiration = cache(async (tripId: string, userId: string): Promise<InspirationItem[] | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("inspiration_items")
    .select("id, url, platform, title, note, place, use_in_planning, added_by, created_at")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (missing(error)) return null;
  if (error) throw new Error(`Failed to load inspiration: ${error.message}`);
  const { data: interest, error: ie } = await supabase.from("inspiration_interest").select("item_id, user_id").eq("trip_id", tripId);
  if (ie) throw new Error(`Failed to load interest: ${ie.message}`);
  return (data ?? []).map((i) => ({
    id: i.id,
    url: i.url,
    platform: i.platform as Platform,
    title: i.title,
    note: i.note,
    place: i.place,
    useInPlanning: i.use_in_planning,
    addedBy: i.added_by,
    createdAt: i.created_at,
    interested: (interest ?? []).filter((x) => x.item_id === i.id).length,
    meInterested: (interest ?? []).some((x) => x.item_id === i.id && x.user_id === userId),
  }));
});
