import "server-only";
import { cache } from "react";
import { z } from "zod";
import { parseSharedAnswers } from "@/domain/checkin/schema";
import { BUDGET_BANDS, type BudgetBand } from "@/domain/checkin/options";
import { reconcileGroup, type GroupSync } from "@/domain/group-sync/reconcile";
import type { CheckinStatus } from "@/domain/trip/stage";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { UserFacingError } from "./errors";

/**
 * Trip data access. Every query runs as the signed-in user, so Row Level
 * Security decides what is visible; these functions additionally validate
 * shapes at the boundary and translate database errors.
 */

export const tripIdSchema = z.uuid();

const tripRow = z.object({
  id: z.uuid(),
  name: z.string(),
  destination_mode: z.enum(["open", "known"]),
  destination: z.string().nullable(),
  expected_group_size: z.number().int().nullable(),
  status: z.enum(["gathering", "planning", "booked", "completed", "cancelled"]),
  created_at: z.string(),
});

export type Trip = {
  id: string;
  name: string;
  destinationMode: "open" | "known";
  destination: string | null;
  expectedGroupSize: number | null;
  status: z.infer<typeof tripRow>["status"];
  createdAt: string;
};

function toTrip(row: z.infer<typeof tripRow>): Trip {
  return {
    id: row.id,
    name: row.name,
    destinationMode: row.destination_mode,
    destination: row.destination,
    expectedGroupSize: row.expected_group_size,
    status: row.status,
    createdAt: row.created_at,
  };
}

const TRIP_COLUMNS = "id, name, destination_mode, destination, expected_group_size, status, created_at";

export type TripWithRole = Trip & { role: "organizer" | "traveler" };

/** Returns the trip if the current user is a member, otherwise null. Deduplicated per request. */
export const getTripForMember = cache(async (tripId: string, userId: string): Promise<TripWithRole | null> => {
  if (!tripIdSchema.safeParse(tripId).success) return null;
  const supabase = await createSupabaseServerClient();
  const [{ data: trip, error }, { data: membership }] = await Promise.all([
    supabase.from("trips").select(TRIP_COLUMNS).eq("id", tripId).maybeSingle(),
    supabase.from("trip_members").select("role").eq("trip_id", tripId).eq("user_id", userId).maybeSingle(),
  ]);
  if (error) throw new Error(`Failed to load trip: ${error.message}`);
  if (!trip || !membership) return null;
  const role = z.enum(["organizer", "traveler"]).parse(membership.role);
  return { ...toTrip(tripRow.parse(trip)), role };
});

export type MyTrip = TripWithRole & { myCheckin: CheckinStatus; joinedAt: string };

export async function listMyTrips(userId: string): Promise<MyTrip[]> {
  const supabase = await createSupabaseServerClient();
  const [{ data: memberships, error }, { data: checkins }] = await Promise.all([
    supabase
      .from("trip_members")
      .select(`role, joined_at, trip:trips (${TRIP_COLUMNS})`)
      .eq("user_id", userId)
      .order("joined_at", { ascending: false }),
    supabase.from("trip_checkins").select("trip_id, status").eq("user_id", userId),
  ]);
  if (error) throw new Error(`Failed to load trips: ${error.message}`);

  const statusByTrip = new Map((checkins ?? []).map((c) => [c.trip_id as string, c.status as CheckinStatus]));
  const row = z.object({ role: z.enum(["organizer", "traveler"]), joined_at: z.string(), trip: tripRow });
  return (memberships ?? []).flatMap((m) => {
    const parsed = row.safeParse(m);
    if (!parsed.success) return [];
    const trip = toTrip(parsed.data.trip);
    return [
      {
        ...trip,
        role: parsed.data.role,
        joinedAt: parsed.data.joined_at,
        myCheckin: statusByTrip.get(trip.id) ?? "not_started",
      },
    ];
  });
}

export const createTripInput = z
  .object({
    name: z.string().trim().min(1, "Give your trip a name.").max(80, "Keep the name under 80 characters."),
    destinationMode: z.enum(["open", "known"]),
    destination: z.string().trim().max(120, "Keep the destination under 120 characters."),
    expectedGroupSize: z.number().int().min(2, "A group trip needs at least 2 people.").max(20, "Up to 20 travelers."),
  })
  .refine((v) => v.destinationMode === "open" || v.destination.length > 0, {
    path: ["destination"],
    message: "Where are you headed?",
  });

export type CreateTripInput = z.infer<typeof createTripInput>;

/** Atomically creates the trip and the caller's organizer membership. */
export async function createTrip(input: CreateTripInput): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_trip", {
    p_name: input.name,
    p_destination_mode: input.destinationMode,
    p_destination: input.destinationMode === "known" ? input.destination : null,
    p_expected_group_size: input.expectedGroupSize,
  });
  if (error) {
    if (error.message.includes("trip_limit_reached")) {
      throw new UserFacingError("You’ve created a lot of trips today. Try again tomorrow.");
    }
    throw new Error(`Failed to create trip: ${error.message}`);
  }
  return z.uuid().parse(data);
}

const rosterRow = z.object({
  user_id: z.uuid(),
  display_name: z.string(),
  role: z.enum(["organizer", "traveler"]),
  joined_at: z.string(),
  checkin_status: z.enum(["not_started", "draft", "submitted"]),
  is_me: z.boolean(),
});

export type RosterEntry = {
  userId: string;
  displayName: string;
  role: "organizer" | "traveler";
  joinedAt: string;
  checkin: CheckinStatus;
  isMe: boolean;
};

export const getRoster = cache(async (tripId: string): Promise<RosterEntry[]> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_trip_roster", { p_trip_id: tripId });
  if (error) throw new Error(`Failed to load travelers: ${error.message}`);
  return z
    .array(rosterRow)
    .parse(data)
    .map((r) => ({
      userId: r.user_id,
      displayName: r.display_name,
      role: r.role,
      joinedAt: r.joined_at,
      checkin: r.checkin_status,
      isMe: r.is_me,
    }));
});

const groupSyncPayload = z.object({
  member_count: z.number().int(),
  checkins: z.array(z.unknown()),
  needs: z.object({
    dietary: z.record(z.string(), z.number().int()),
    accessibility: z.record(z.string(), z.number().int()),
    notes_count: z.number().int(),
  }),
  departures: z.array(z.string()),
  budget: z.object({
    submitted_count: z.number().int(),
    hard_count: z.number().int(),
    band: z.enum(Object.keys(BUDGET_BANDS) as [BudgetBand, ...BudgetBand[]]).nullable(),
  }),
});

/** Loads anonymized inputs from the database and reconciles them. */
export async function getGroupSync(trip: Trip): Promise<GroupSync> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_group_sync_inputs", { p_trip_id: trip.id });
  if (error) throw new Error(`Failed to load group sync: ${error.message}`);
  const payload = groupSyncPayload.parse(data);
  const ctx = { destinationMode: trip.destinationMode };
  return reconcileGroup({
    trip: {
      destinationMode: trip.destinationMode,
      destination: trip.destination,
      expectedGroupSize: trip.expectedGroupSize,
    },
    memberCount: payload.member_count,
    // Check-ins that no longer match the schema are skipped rather than trusted.
    checkins: payload.checkins.flatMap((c) => parseSharedAnswers(c, ctx) ?? []),
    needs: {
      dietary: payload.needs.dietary,
      accessibility: payload.needs.accessibility,
      notesCount: payload.needs.notes_count,
    },
    departures: payload.departures,
    budget: {
      submittedCount: payload.budget.submitted_count,
      hardCount: payload.budget.hard_count,
      band: payload.budget.band,
    },
  });
}

