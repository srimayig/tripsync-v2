import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, signUp, type TestDb } from "./harness";

const ORGANIZER = "11111111-1111-4111-8111-111111111111";
const FRIEND = "22222222-2222-4222-8222-222222222222";
const STRANGER = "33333333-3333-4333-8333-333333333333";
const FRIEND_2 = "44444444-4444-4444-8444-444444444444";
const HOST = "55555555-5555-4555-8555-555555555555";

let db: TestDb;

beforeAll(async () => {
  db = await createTestDb();
  await signUp(db, ORGANIZER, "Maya");
  await signUp(db, FRIEND, "Jordan");
  await signUp(db, STRANGER, "Sam");
  await signUp(db, FRIEND_2, "Priya");
  await signUp(db, HOST, "Alex");
});

async function createTrip(userId: string, name = "Tahoe weekend") {
  return as(db, userId, async () => {
    const r = await db.query<{ id: string }>(
      "select public.create_trip($1, 'open', null, 4::smallint) as id",
      [name],
    );
    return r.rows[0].id;
  });
}

async function createInvite(userId: string, tripId: string) {
  return as(db, userId, async () => {
    const r = await db.query<{ token: string; id: string }>(
      "insert into public.trip_invitations (trip_id) values ($1) returning id, token",
      [tripId],
    );
    return r.rows[0];
  });
}

async function join(userId: string, token: string) {
  return as(db, userId, async () => {
    const r = await db.query<{ id: string }>("select public.accept_trip_invitation($1) as id", [token]);
    return r.rows[0].id;
  });
}

async function submitCheckin(userId: string, tripId: string, budgetCents: number, answers: object = {}) {
  await as(db, userId, () =>
    db.query(
      `insert into public.trip_checkins (trip_id, status, answers, budget_max_cents, budget_is_hard, submitted_at)
       values ($1, 'submitted', $2, $3, true, now())`,
      [tripId, JSON.stringify(answers), budgetCents],
    ),
  );
}

describe("trip creation", () => {
  it("creates the trip and organizer membership atomically", async () => {
    const tripId = await createTrip(ORGANIZER);
    const rows = await as(db, ORGANIZER, () =>
      db.query<{ role: string }>("select role from public.trip_members where trip_id = $1", [tripId]),
    );
    expect(rows.rows).toEqual([{ role: "organizer" }]);
  });

  it("leaves nothing behind when creation fails validation", async () => {
    await expect(
      as(db, ORGANIZER, () =>
        db.query("select public.create_trip('', 'open', null, 4::smallint)"),
      ),
    ).rejects.toThrow(/check constraint/);
    const count = await db.query<{ n: number }>("select count(*)::int as n from public.trips where name = ''");
    expect(count.rows[0].n).toBe(0);
  });

  it("requires a destination when mode is 'known'", async () => {
    await expect(
      as(db, ORGANIZER, () => db.query("select public.create_trip('X', 'known', '  ', 4::smallint)")),
    ).rejects.toThrow(/trips_destination_matches_mode/);
  });

  it("rejects anonymous callers", async () => {
    await expect(
      as(db, null, () => db.query("select public.create_trip('X', 'open', null, 4::smallint)")),
    ).rejects.toThrow(/permission denied/);
  });

  it("users cannot insert trips or memberships directly", async () => {
    const tripId = await createTrip(ORGANIZER);
    await expect(
      as(db, STRANGER, () =>
        db.query("insert into public.trips (name, created_by) values ('x', $1)", [STRANGER]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(db, STRANGER, () =>
        db.query("insert into public.trip_members (trip_id, user_id, role) values ($1, $2, 'organizer')", [
          tripId,
          STRANGER,
        ]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("members cannot promote themselves", async () => {
    const tripId = await createTrip(ORGANIZER);
    const { token } = await createInvite(ORGANIZER, tripId);
    await join(FRIEND, token);
    await expect(
      as(db, FRIEND, () =>
        db.query("update public.trip_members set role = 'organizer' where trip_id = $1", [tripId]),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("trip visibility", () => {
  it("non-members and anon cannot see a trip", async () => {
    const tripId = await createTrip(ORGANIZER);
    const stranger = await as(db, STRANGER, () =>
      db.query("select id from public.trips where id = $1", [tripId]),
    );
    expect(stranger.rows).toHaveLength(0);
    await expect(
      as(db, null, () => db.query("select id from public.trips where id = $1", [tripId])),
    ).rejects.toThrow(/permission denied/);
  });

  it("members see the trip but only their own membership row", async () => {
    const tripId = await createTrip(ORGANIZER);
    const { token } = await createInvite(ORGANIZER, tripId);
    await join(FRIEND, token);
    const trips = await as(db, FRIEND, () => db.query("select id from public.trips where id = $1", [tripId]));
    expect(trips.rows).toHaveLength(1);
    const members = await as(db, FRIEND, () =>
      db.query("select user_id from public.trip_members where trip_id = $1", [tripId]),
    );
    expect(members.rows).toEqual([{ user_id: FRIEND }]);
  });
});

describe("invitations", () => {
  it("only organizers can create and read invitations", async () => {
    const tripId = await createTrip(ORGANIZER);
    const invite = await createInvite(ORGANIZER, tripId);
    expect(invite.token).toMatch(/^[0-9a-f]{64}$/);

    await join(FRIEND, invite.token);
    await expect(createInvite(FRIEND, tripId)).rejects.toThrow(/row-level security/);
    await expect(createInvite(STRANGER, tripId)).rejects.toThrow(/row-level security/);

    const friendView = await as(db, FRIEND, () =>
      db.query("select token from public.trip_invitations where trip_id = $1", [tripId]),
    );
    expect(friendView.rows).toHaveLength(0);
  });

  it("users cannot choose their own token or extend expiry", async () => {
    const tripId = await createTrip(ORGANIZER);
    await expect(
      as(db, ORGANIZER, () =>
        db.query("insert into public.trip_invitations (trip_id, token) values ($1, $2)", [tripId, "a".repeat(64)]),
      ),
    ).rejects.toThrow(/permission denied/);
    const { id } = await createInvite(ORGANIZER, tripId);
    await expect(
      as(db, ORGANIZER, () =>
        db.query("update public.trip_invitations set expires_at = now() + interval '1 year' where id = $1", [id]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("anon can preview a valid link but learns nothing from an invalid one", async () => {
    const tripId = await createTrip(ORGANIZER, "Big Sur escape");
    const { token } = await createInvite(ORGANIZER, tripId);
    const valid = await as(db, null, () =>
      db.query("select * from public.get_trip_invitation_preview($1)", [token]),
    );
    expect(valid.rows[0]).toMatchObject({ status: "valid", trip_name: "Big Sur escape", organizer_name: "Maya", member_count: 1 });

    const invalid = await as(db, null, () =>
      db.query("select * from public.get_trip_invitation_preview($1)", ["f".repeat(64)]),
    );
    expect(invalid.rows[0]).toMatchObject({ status: "invalid", trip_name: null });

    const malformed = await as(db, null, () =>
      db.query("select * from public.get_trip_invitation_preview($1)", ["' or 1=1 --"]),
    );
    expect(malformed.rows[0]).toMatchObject({ status: "invalid" });
  });

  it("joining is idempotent and never duplicates membership", async () => {
    const tripId = await createTrip(ORGANIZER);
    const { token, id } = await createInvite(ORGANIZER, tripId);
    expect(await join(FRIEND, token)).toBe(tripId);
    expect(await join(FRIEND, token)).toBe(tripId);
    const count = await db.query<{ n: number }>(
      "select count(*)::int as n from public.trip_members where trip_id = $1 and user_id = $2",
      [tripId, FRIEND],
    );
    expect(count.rows[0].n).toBe(1);
    const uses = await db.query<{ use_count: number }>("select use_count from public.trip_invitations where id = $1", [id]);
    expect(uses.rows[0].use_count).toBe(1);
    const role = await db.query<{ role: string }>(
      "select role from public.trip_members where trip_id = $1 and user_id = $2",
      [tripId, FRIEND],
    );
    expect(role.rows[0].role).toBe("traveler");
  });

  it("the organizer joining their own link keeps the organizer role", async () => {
    const tripId = await createTrip(ORGANIZER);
    const { token } = await createInvite(ORGANIZER, tripId);
    await join(ORGANIZER, token);
    const role = await db.query<{ role: string }>(
      "select role from public.trip_members where trip_id = $1 and user_id = $2",
      [tripId, ORGANIZER],
    );
    expect(role.rows[0].role).toBe("organizer");
  });

  it("rejects revoked, expired, exhausted and unknown tokens", async () => {
    const tripId = await createTrip(ORGANIZER);

    const revoked = await createInvite(ORGANIZER, tripId);
    await as(db, ORGANIZER, () =>
      db.query("update public.trip_invitations set revoked_at = now() where id = $1", [revoked.id]),
    );
    await expect(join(STRANGER, revoked.token)).rejects.toThrow(/invitation_revoked/);

    const expired = await createInvite(ORGANIZER, tripId);
    await db.query(
      "update public.trip_invitations set created_at = now() - interval '20 days', expires_at = now() - interval '1 day' where id = $1",
      [expired.id],
    );
    await expect(join(STRANGER, expired.token)).rejects.toThrow(/invitation_expired/);

    const exhausted = await createInvite(ORGANIZER, tripId);
    await db.query("update public.trip_invitations set max_uses = 1 where id = $1", [exhausted.id]);
    await join(FRIEND, exhausted.token);
    await expect(join(STRANGER, exhausted.token)).rejects.toThrow(/invitation_exhausted/);

    await expect(join(STRANGER, "0".repeat(64))).rejects.toThrow(/invitation_invalid/);
    await expect(join(STRANGER, "not-a-token")).rejects.toThrow(/invitation_invalid/);

    const stillOut = await as(db, STRANGER, () => db.query("select id from public.trips where id = $1", [tripId]));
    expect(stillOut.rows).toHaveLength(0);
  });

  it("non-organizers cannot revoke links", async () => {
    const tripId = await createTrip(ORGANIZER);
    const invite = await createInvite(ORGANIZER, tripId);
    await join(FRIEND, invite.token);
    const r = await as(db, FRIEND, () =>
      db.query("update public.trip_invitations set revoked_at = now() where id = $1", [invite.id]),
    );
    expect(r.affectedRows).toBe(0);
  });
});

describe("check-ins and privacy", () => {
  async function tripWithFriend() {
    const tripId = await createTrip(ORGANIZER);
    const { token } = await createInvite(ORGANIZER, tripId);
    await join(FRIEND, token);
    return { tripId, token };
  }

  it("travelers read and write only their own check-in", async () => {
    const { tripId } = await tripWithFriend();
    await submitCheckin(ORGANIZER, tripId, 31_700);

    const friendView = await as(db, FRIEND, () =>
      db.query("select budget_max_cents from public.trip_checkins where trip_id = $1", [tripId]),
    );
    expect(friendView.rows).toHaveLength(0);

    const tamper = await as(db, FRIEND, () =>
      db.query("update public.trip_checkins set budget_max_cents = 1000 where trip_id = $1 and user_id = $2", [
        tripId,
        ORGANIZER,
      ]),
    );
    expect(tamper.affectedRows).toBe(0);

    const own = await as(db, ORGANIZER, () =>
      db.query<{ budget_max_cents: number }>("select budget_max_cents from public.trip_checkins where trip_id = $1", [tripId]),
    );
    expect(own.rows).toEqual([{ budget_max_cents: 31_700 }]);
  });

  it("cannot write a check-in for someone else or for a trip you are not in", async () => {
    const { tripId } = await tripWithFriend();
    await expect(
      as(db, FRIEND, () =>
        db.query("insert into public.trip_checkins (trip_id, user_id) values ($1, $2)", [tripId, ORGANIZER]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(db, STRANGER, () => db.query("insert into public.trip_checkins (trip_id) values ($1)", [tripId])),
    ).rejects.toThrow(/foreign key/);
  });

  it("budget can never be stored inside answers", async () => {
    const { tripId } = await tripWithFriend();
    await expect(
      as(db, FRIEND, () =>
        db.query("insert into public.trip_checkins (trip_id, answers) values ($1, $2)", [
          tripId,
          JSON.stringify({ budget: { maxPerPersonCents: 500 } }),
        ]),
      ),
    ).rejects.toThrow(/trip_checkins_answers_shape/);
  });

  it("a submitted check-in must include a budget", async () => {
    const { tripId } = await tripWithFriend();
    await expect(
      as(db, FRIEND, () =>
        db.query("insert into public.trip_checkins (trip_id, status, submitted_at) values ($1, 'submitted', now())", [tripId]),
      ),
    ).rejects.toThrow(/trip_checkins_submitted_has_budget/);
  });

  it("roster shows names and progress to members only, never budgets", async () => {
    const { tripId } = await tripWithFriend();
    await submitCheckin(ORGANIZER, tripId, 40_000);
    const roster = await as(db, FRIEND, () =>
      db.query<{ display_name: string; role: string; checkin_status: string; is_me: boolean }>(
        "select display_name, role, checkin_status, is_me from public.get_trip_roster($1)",
        [tripId],
      ),
    );
    expect(roster.rows).toEqual([
      { display_name: "Maya", role: "organizer", checkin_status: "submitted", is_me: false },
      { display_name: "Jordan", role: "traveler", checkin_status: "not_started", is_me: true },
    ]);
    expect(JSON.stringify(roster.rows)).not.toContain("40000");

    await expect(
      as(db, STRANGER, () => db.query("select * from public.get_trip_roster($1)", [tripId])),
    ).rejects.toThrow(/not_a_member/);
    await expect(
      as(db, null, () => db.query("select * from public.get_trip_roster($1)", [tripId])),
    ).rejects.toThrow(/permission denied/);
  });

  it("group sync hides budgets until 3 exist, then exposes only a coarse band", async () => {
    const { tripId, token } = await tripWithFriend();
    await join(FRIEND_2, token);
    await submitCheckin(ORGANIZER, tripId, 52_300, { pace: "balanced" });
    await submitCheckin(FRIEND, tripId, 31_700, { pace: "packed" });

    const two = await as(db, FRIEND, () =>
      db.query<{ g: { member_count: number; checkins: unknown[]; budget: Record<string, unknown> } }>(
        "select public.get_group_sync_inputs($1) as g",
        [tripId],
      ),
    );
    expect(two.rows[0].g.member_count).toBe(3);
    expect(two.rows[0].g.checkins).toHaveLength(2);
    expect(two.rows[0].g.budget).toEqual({ submitted_count: 2, hard_count: 2, band: null });

    await submitCheckin(FRIEND_2, tripId, 88_800, { pace: "relaxed" });
    const three = await as(db, FRIEND_2, () =>
      db.query<{ g: { budget: { band: string } } }>("select public.get_group_sync_inputs($1) as g", [tripId]),
    );
    expect(three.rows[0].g.budget.band).toBe("250_400");

    const serialized = JSON.stringify(three.rows[0].g);
    for (const cents of ["52300", "31700", "88800", "523", "317", "888"]) {
      expect(serialized).not.toContain(cents);
    }
    for (const id of [ORGANIZER, FRIEND, FRIEND_2]) expect(serialized).not.toContain(id);

    await expect(
      as(db, STRANGER, () => db.query("select public.get_group_sync_inputs($1)", [tripId])),
    ).rejects.toThrow(/not_a_member/);
  });

  it("group sync never links sensitive fields to a traveler record", async () => {
    const { tripId } = await tripWithFriend();
    await submitCheckin(ORGANIZER, tripId, 40_000, {
      departureCity: "Davis",
      pace: "relaxed",
      dietary: ["vegan"],
      dietaryNotes: "severe peanut allergy",
      accessibility: ["step_free"],
      accessibilityNotes: "I use a wheelchair",
      notes: "private planning note",
      nonNegotiables: ["budget", "dietary", "accessibility", "dates"],
    });
    await submitCheckin(FRIEND, tripId, 40_000, { departureCity: "Berkeley", pace: "packed", dietary: ["vegan"] });

    const r = await as(db, FRIEND, () =>
      db.query<{ g: { checkins: Record<string, unknown>[]; needs: unknown; departures: string[] } }>(
        "select public.get_group_sync_inputs($1) as g",
        [tripId],
      ),
    );
    const g = r.rows[0].g;
    for (const record of g.checkins) {
      for (const key of ["departureCity", "dietary", "dietaryNotes", "accessibility", "accessibilityNotes", "notes"]) {
        expect(record).not.toHaveProperty(key);
      }
      expect(record.nonNegotiables).not.toContain("dietary");
      expect(record.nonNegotiables).not.toContain("accessibility");
    }
    expect(g.checkins.find((c) => c.pace === "relaxed")?.nonNegotiables).toEqual(["budget", "dates"]);
    expect(g.needs).toEqual({ dietary: { vegan: 2 }, accessibility: { step_free: 1 }, notes_count: 1 });
    expect(g.departures).toEqual(["Berkeley", "Davis"]);
    const serialized = JSON.stringify(g);
    for (const secret of ["peanut", "wheelchair", "private planning note"]) expect(serialized).not.toContain(secret);
  });

  it("drafts are excluded from group sync", async () => {
    const { tripId } = await tripWithFriend();
    await as(db, FRIEND, () =>
      db.query("insert into public.trip_checkins (trip_id, answers) values ($1, $2)", [tripId, '{"pace":"packed"}']),
    );
    const g = await as(db, ORGANIZER, () =>
      db.query<{ g: { checkins: unknown[] } }>("select public.get_group_sync_inputs($1) as g", [tripId]),
    );
    expect(g.rows[0].g.checkins).toHaveLength(0);
  });
});

describe("joining, then checking in (the data the app routes on)", () => {
  // Mirrors getMyCheckinProgress: the caller's own row, read under RLS.
  async function myProgress(userId: string, tripId: string) {
    const r = await as(db, userId, () =>
      db.query<{ status: string; current_step: string | null }>(
        "select status, current_step from public.trip_checkins where trip_id = $1 and user_id = $2",
        [tripId, userId],
      ),
    );
    return r.rows[0] ?? null;
  }

  async function saveDraft(userId: string, tripId: string, step: string) {
    await as(db, userId, () =>
      db.query(
        "insert into public.trip_checkins (trip_id, status, answers, current_step) values ($1, 'draft', $2, $3)",
        [tripId, JSON.stringify({ departureCity: "Davis, CA" }), step],
      ),
    );
  }

  async function memberships(userId: string, tripId: string) {
    const r = await db.query<{ n: number }>(
      "select count(*)::int as n from public.trip_members where trip_id = $1 and user_id = $2",
      [tripId, userId],
    );
    return r.rows[0].n;
  }

  it("a new member has no check-in yet, so they are sent to start one", async () => {
    const tripId = await createTrip(HOST);
    await submitCheckin(HOST, tripId, 40_000);
    const { token } = await createInvite(HOST, tripId);

    expect(await join(FRIEND, token)).toBe(tripId);
    // The organizer's submitted check-in must never leak into the new member's status.
    expect(await myProgress(FRIEND, tripId)).toBeNull();
    const roster = await as(db, FRIEND, () =>
      db.query<{ checkin_status: string; is_me: boolean }>("select checkin_status, is_me from public.get_trip_roster($1)", [
        tripId,
      ]),
    );
    expect(roster.rows.find((r) => r.is_me)?.checkin_status).toBe("not_started");
  });

  it("a returning member with an incomplete check-in keeps their draft and saved step", async () => {
    const tripId = await createTrip(HOST);
    const { token, id } = await createInvite(HOST, tripId);
    await join(FRIEND, token);
    await saveDraft(FRIEND, tripId, "budget");

    expect(await join(FRIEND, token)).toBe(tripId);
    expect(await myProgress(FRIEND, tripId)).toEqual({ status: "draft", current_step: "budget" });
    expect(await memberships(FRIEND, tripId)).toBe(1);
    const uses = await db.query<{ use_count: number }>("select use_count from public.trip_invitations where id = $1", [id]);
    expect(uses.rows[0].use_count).toBe(1);
  });

  it("a returning member who already submitted stays submitted with answers intact", async () => {
    const tripId = await createTrip(HOST);
    const { token } = await createInvite(HOST, tripId);
    await join(FRIEND, token);
    await submitCheckin(FRIEND, tripId, 25_000, { departureCity: "Davis, CA" });

    expect(await join(FRIEND, token)).toBe(tripId);
    const row = await as(db, FRIEND, () =>
      db.query<{ status: string; budget_max_cents: number; answers: { departureCity: string } }>(
        "select status, budget_max_cents, answers from public.trip_checkins where trip_id = $1",
        [tripId],
      ),
    );
    expect(row.rows).toEqual([{ status: "submitted", budget_max_cents: 25_000, answers: { departureCity: "Davis, CA" } }]);
  });

  it("a returning member can still re-enter after the link is revoked", async () => {
    const tripId = await createTrip(HOST);
    const { token, id } = await createInvite(HOST, tripId);
    await join(FRIEND, token);
    await as(db, HOST, () =>
      db.query("update public.trip_invitations set revoked_at = now() where id = $1", [id]),
    );
    expect(await join(FRIEND, token)).toBe(tripId);
    await expect(join(STRANGER, token)).rejects.toThrow(/invitation_revoked/);
  });

  it("non-members can neither start a check-in nor read anyone's progress", async () => {
    const tripId = await createTrip(HOST);
    const { token } = await createInvite(HOST, tripId);
    await join(FRIEND, token);
    await saveDraft(FRIEND, tripId, "vibe");

    const peek = await as(db, STRANGER, () =>
      db.query("select status from public.trip_checkins where trip_id = $1", [tripId]),
    );
    expect(peek.rows).toHaveLength(0);
    await expect(
      as(db, STRANGER, () =>
        db.query("insert into public.trip_checkins (trip_id, status, answers) values ($1, 'draft', '{}')", [tripId]),
      ),
    ).rejects.toThrow(/foreign key/);
    await expect(
      as(db, STRANGER, () => db.query("select * from public.get_trip_roster($1)", [tripId])),
    ).rejects.toThrow();
    await expect(join(null as unknown as string, token)).rejects.toThrow(/permission denied/);
  });
});

describe("traveler preferences", () => {
  it("are private to their owner", async () => {
    await as(db, FRIEND, () =>
      db.query("insert into public.traveler_preferences (preferences) values ($1)", ['{"pace":"packed"}']),
    );
    const stranger = await as(db, STRANGER, () => db.query("select * from public.traveler_preferences"));
    expect(stranger.rows).toHaveLength(0);
    const tamper = await as(db, STRANGER, () =>
      db.query("update public.traveler_preferences set preferences = '{}' where user_id = $1", [FRIEND]),
    );
    expect(tamper.affectedRows).toBe(0);
    await expect(
      as(db, STRANGER, () =>
        db.query("insert into public.traveler_preferences (user_id, preferences) values ($1, '{}')", [FRIEND]),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("anonymous access", () => {
  it("anon cannot read any trip tables", async () => {
    for (const table of ["trips", "trip_members", "trip_invitations", "trip_checkins", "traveler_preferences", "profiles"]) {
      await expect(as(db, null, () => db.query(`select 1 from public.${table} limit 1`))).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it("anon can execute only the invitation preview", async () => {
    const r = await db.query<{ proname: string; can: boolean }>(
      `select p.proname, has_function_privilege('anon', p.oid, 'execute') as can
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' order by p.proname`,
    );
    const allowed = r.rows.filter((x) => x.can).map((x) => x.proname);
    expect(allowed).toEqual(["get_trip_invitation_preview"]);
  });
});
