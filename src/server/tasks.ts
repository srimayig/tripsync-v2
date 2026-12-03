import "server-only";
import { cache } from "react";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Bookings & Tasks, read as the signed-in member (RLS). TripSync never books anything. */

export const TASK_CATEGORIES = ["lodging", "transport", "activity", "other"] as const;
export const TASK_STATUSES = ["todo", "in_progress", "booked", "done"] as const;

export const taskInput = z.object({
  category: z.enum(TASK_CATEGORIES),
  title: z.string().trim().min(1).max(120),
  assignee: z.uuid().nullable(),
  link: z.string().trim().max(2048).nullable(),
  note: z.string().trim().max(500).nullable(),
  reportedCents: z.number().int().min(0).max(100_000_000).nullable(),
});

export type Task = {
  id: string;
  category: (typeof TASK_CATEGORIES)[number];
  title: string;
  assignee: string | null;
  status: (typeof TASK_STATUSES)[number];
  link: string | null;
  note: string | null;
  reportedCents: number | null;
  needsVerification: boolean;
  createdBy: string;
  updatedAt: string;
};

/** null when the collaboration migration isn't applied yet. */
export const getTasks = cache(async (tripId: string): Promise<Task[] | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("trip_tasks")
    .select("id, category, title, assignee, status, link, note, reported_cents, needs_verification, created_by, updated_at")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error && ["42P01", "PGRST205"].includes(error.code ?? "")) return null;
  if (error) throw new Error(`Failed to load tasks: ${error.message}`);
  return (data ?? []).map((t) => ({
    id: t.id,
    category: t.category,
    title: t.title,
    assignee: t.assignee,
    status: t.status,
    link: t.link,
    note: t.note,
    reportedCents: t.reported_cents,
    needsVerification: t.needs_verification,
    createdBy: t.created_by,
    updatedAt: t.updated_at,
  }));
});
