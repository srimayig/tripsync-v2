"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { parseInspirationLink } from "@/domain/inspiration/links";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth";
import { pendingSuggestions, suggestTasks } from "@/domain/planning/task-suggestions";
import { getLatestItinerary } from "@/server/planning/queries";
import { TASK_STATUSES, getTasks, taskInput } from "@/server/tasks";
import { getTripForMember, tripIdSchema } from "@/server/trips";

/**
 * Bookings & Tasks. Members record what they've done themselves; TripSync
 * never books, never checks availability and never fetches links. RLS
 * limits edits to the task's creator, its assignee or the organizer.
 */

export type TaskState = { error?: string; done?: boolean };

function safeLink(raw: string | null): { ok: true; url: string | null } | { ok: false } {
  if (!raw) return { ok: true, url: null };
  const parsed = parseInspirationLink(raw); // https only, no credentials or private hosts
  return parsed.ok ? { ok: true, url: parsed.link.url } : { ok: false };
}

const dollars = (v: FormDataEntryValue | null) => {
  if (typeof v !== "string" || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
};
const str = (v: FormDataEntryValue | null) => (typeof v === "string" && v.trim() ? v.trim() : null);

export async function addTaskAction(tripId: string, _prev: TaskState, form: FormData): Promise<TaskState> {
  if (!tripIdSchema.safeParse(tripId).success) return { error: "That request wasn’t valid." };
  const user = await requireUser(`/trips/${tripId}/tasks`);
  const parsed = taskInput.safeParse({
    category: form.get("category"),
    title: str(form.get("title")) ?? "",
    assignee: str(form.get("assignee")),
    link: str(form.get("link")),
    note: str(form.get("note")),
    reportedCents: dollars(form.get("reported")),
  });
  if (!parsed.success) return { error: "Check the task details and try again." };
  const link = safeLink(parsed.data.link);
  if (!link.ok) return { error: "Links must be https web addresses." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("trip_tasks").insert({
    trip_id: tripId,
    created_by: user.id,
    category: parsed.data.category,
    title: parsed.data.title,
    assignee: parsed.data.assignee,
    link: link.url,
    note: parsed.data.note,
    reported_cents: parsed.data.reportedCents,
  });
  if (error) {
    console.error("task insert failed", error.code);
    return { error: error.code === "23503" ? "That person isn’t on this trip." : "Couldn’t add the task. Try again." };
  }
  refresh();
  return { done: true };
}

export async function setTaskStatusAction(tripId: string, taskId: string, status: string): Promise<TaskState> {
  const s = z.enum(TASK_STATUSES).safeParse(status);
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(taskId).success || !s.success) return { error: "That request wasn’t valid." };
  await requireUser(`/trips/${tripId}/tasks`);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("trip_tasks").update({ status: s.data }).eq("id", taskId).eq("trip_id", tripId).select("id");
  if (error || !data?.length) return { error: "Only the person who added it, its assignee or the organizer can update this." };
  refresh();
  return { done: true };
}

export async function setTaskVerifiedAction(tripId: string, taskId: string, verified: boolean): Promise<TaskState> {
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(taskId).success || typeof verified !== "boolean") return { error: "That request wasn’t valid." };
  await requireUser(`/trips/${tripId}/tasks`);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("trip_tasks").update({ needs_verification: !verified }).eq("id", taskId).eq("trip_id", tripId).select("id");
  if (error || !data?.length) return { error: "Only the person who added it, its assignee or the organizer can update this." };
  refresh();
  return { done: true };
}

export async function removeTaskAction(tripId: string, taskId: string): Promise<TaskState> {
  if (!tripIdSchema.safeParse(tripId).success || !z.uuid().safeParse(taskId).success) return { error: "That request wasn’t valid." };
  await requireUser(`/trips/${tripId}/tasks`);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("trip_tasks").delete().eq("id", taskId).eq("trip_id", tripId).select("id");
  if (error || !data?.length) return { error: "Only the person who added it or the organizer can remove this." };
  refresh();
  return { done: true };
}

/**
 * Adds tasks suggested from the latest itinerary. The suggestions are
 * recomputed here from stored data (never taken from the client), matched by
 * key, and skipped if a task with the same title already exists. Each new
 * task starts as "to do" and unconfirmed.
 */
export async function addSuggestedTasksAction(tripId: string, keys: string[]): Promise<TaskState> {
  const parsedKeys = z.array(z.string().min(1).max(80)).min(1).max(40).safeParse(keys);
  if (!tripIdSchema.safeParse(tripId).success || !parsedKeys.success) return { error: "That request wasn’t valid." };
  const user = await requireUser(`/trips/${tripId}/tasks`);
  if (!(await getTripForMember(tripId, user.id))) return { error: "That request wasn’t valid." };
  const [itinerary, tasks] = await Promise.all([getLatestItinerary(tripId), getTasks(tripId)]);
  if (!itinerary || tasks === null) return { error: "There’s no itinerary to suggest tasks from yet." };
  const wanted = new Set(parsedKeys.data);
  const rows = pendingSuggestions(suggestTasks(itinerary), tasks.map((t) => t.title))
    .filter((s) => wanted.has(s.key))
    .map((s) => ({ trip_id: tripId, created_by: user.id, category: s.category, title: s.title, note: s.note }));
  if (rows.length === 0) {
    refresh();
    return { done: true };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("trip_tasks").insert(rows);
  if (error) {
    console.error("suggested task insert failed", error.code);
    return { error: "Couldn’t add the tasks. Try again." };
  }
  refresh();
  return { done: true };
}
