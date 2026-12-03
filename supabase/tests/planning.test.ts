import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, signUp, type TestDb } from "./harness";

/**
 * Authorization and integrity of AI planning data (20261204000000_planning).
 * Paid-call bookkeeping and AI results are written only by the server's
 * trusted role; members can read their own trip's results; nobody else can.
 */

const ORGANIZER = "11111111-1111-4111-8111-111111111111";
const FRIEND = "22222222-2222-4222-8222-222222222222";
const STRANGER = "33333333-3333-4333-8333-333333333333";

const LIMITS = { user_daily_generations: 10, trip_daily_generations: 10, app_daily_generations: 100, app_daily_micros: 10_000_000 };

let db: TestDb;
let tripId: string;

async function asService<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role; reset request.jwt.claim.sub; set role service_role;");
  try {
    return await fn();
  } finally {
    await db.exec("reset role;");
  }
}

async function createTrip(userId: string) {
  return as(db, userId, async () => {
    const r = await db.query<{ id: string }>("select public.create_trip('Planning test', 'open', null, 2::smallint) as id");
    return r.rows[0].id;
  });
}

async function addMember(trip: string, userId: string) {
  const token = await as(db, ORGANIZER, async () => {
    const r = await db.query<{ token: string }>("insert into public.trip_invitations (trip_id) values ($1) returning token", [trip]);
    return r.rows[0].token;
  });
  await as(db, userId, () => db.query("select public.accept_trip_invitation($1)", [token]));
}

async function submit(userId: string, trip: string, budgetCents: number) {
  await as(db, userId, () =>
    db.query(
      `insert into public.trip_checkins (trip_id, status, answers, budget_max_cents, budget_is_hard, submitted_at)
       values ($1, 'submitted', $2, $3, true, now())`,
      [trip, JSON.stringify({ nights: 2, dietaryNotes: "private" }), budgetCents],
    ),
  );
}

function begin(
  trip: string,
  opts: { user?: string; kind?: string; optionId?: string | null; reserve?: number; limits?: object } = {},
) {
  return asService(async () => {
    const r = await db.query<{ id: string }>(
      "select public.ai_begin_generation($1, $2, $3, '2:2:-', 2, $4, 'test-model', $5, $6) as id",
      [trip, opts.user ?? ORGANIZER, opts.kind ?? "recommendations", opts.optionId ?? null, opts.reserve ?? 1_000, JSON.stringify(opts.limits ?? LIMITS)],
    );
    return r.rows[0].id;
  });
}

const costs = [
  { category: "lodging", label: "Cabin", allocation: "shared", amount_cents: 60_000, evidence: "estimated", source_refs: [1], note: null },
  { category: "food", label: "Food", allocation: "per_person", amount_cents: null, evidence: "unknown", source_refs: [], note: null },
];
const sources = [{ ref: 1, kind: "web", title: "Guide", url: "https://example.com/guide" }];

const recPayload = (verdicts: string[] = ["recommended", "rejected"], researchMode: string | null = "none") => ({
  summary: { assumptions: [], ...(researchMode ? { researchMode } : {}) },
  sources,
  options: verdicts.map((verdict, i) => ({
    verdict,
    title: `Option ${i + 1}`,
    destination: "Lake Tahoe",
    region: "California",
    content: { title: `Option ${i + 1}`, ...(researchMode ? { researchMode } : {}) },
    validation: { checks: [] },
    per_person_cents: 30_000,
    cost_completeness: "partial",
    budget_fit: "unknown",
    costs,
  })),
});

async function saveRecs(requestId: string, payload: object = recPayload()) {
  return asService(async () => {
    const r = await db.query<{ id: string }>("select public.save_recommendation_set($1, $2) as id", [requestId, JSON.stringify(payload)]);
    return r.rows[0].id;
  });
}

const itineraryPayload = {
  status: "valid",
  overview: { title: "Plan", researchMode: "none" },
  validation: { checks: [] },
  per_person_cents: 30_000,
  cost_completeness: "partial",
  budget_fit: "unknown",
  items: [{ day: 1, date: "2027-03-06", position: 1, slot: "travel", kind: "travel", title: "Drive", details: "", duration_minutes: 200, optional: false, source_refs: [1] }],
  costs,
  sources,
};

beforeAll(async () => {
  db = await createTestDb();
  await signUp(db, ORGANIZER, "Maya");
  await signUp(db, FRIEND, "Jordan");
  await signUp(db, STRANGER, "Sam");
  tripId = await createTrip(ORGANIZER);
  await addMember(tripId, FRIEND);
  await submit(ORGANIZER, tripId, 40_000);
  await submit(FRIEND, tripId, 55_000);
});

describe("planning inputs", () => {
  it("are only available to the server's trusted role", async () => {
    for (const user of [ORGANIZER, FRIEND, STRANGER, null]) {
      await expect(as(db, user, () => db.query("select public.get_planning_inputs($1)", [tripId]))).rejects.toThrow(/permission denied/);
    }
    const r = await asService(() => db.query<{ j: { participants: object[]; member_count: number } }>("select public.get_planning_inputs($1) as j", [tripId]));
    expect(r.rows[0].j.member_count).toBe(2);
    expect(r.rows[0].j.participants).toHaveLength(2);
    // No identities alongside private answers.
    expect(JSON.stringify(r.rows[0].j)).not.toMatch(new RegExp(`${ORGANIZER}|${FRIEND}|user_id`));
  });

  it("expose only counts to members, and nothing to strangers", async () => {
    const r = await as(db, FRIEND, () => db.query<{ j: object }>("select public.get_planning_snapshot($1) as j", [tripId]));
    expect(Object.keys(r.rows[0].j).sort()).toEqual(["last_submitted_at", "member_count", "submitted_count"]);
    await expect(as(db, STRANGER, () => db.query("select public.get_planning_snapshot($1)", [tripId]))).rejects.toThrow(/not_a_member/);
    await expect(as(db, null, () => db.query("select public.get_planning_snapshot($1)", [tripId]))).rejects.toThrow(/permission denied/);
  });
});

describe("generation lifecycle", () => {
  it("can't be started or forged by end users", async () => {
    for (const user of [ORGANIZER, FRIEND, STRANGER, null]) {
      await expect(
        as(db, user, () => db.query("select public.ai_begin_generation($1, $2, 'recommendations', 'x', 1, null, 'm', 0, '{}')", [tripId, ORGANIZER])),
      ).rejects.toThrow(/permission denied/);
      await expect(
        as(db, user, () => db.query("insert into public.recommendation_sets (trip_id, request_id, input_revision, participant_count, model) values ($1, gen_random_uuid(), 'x', 1, 'm')", [tripId])),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("only starts for the trip's organizer", async () => {
    await expect(begin(tripId, { user: FRIEND })).rejects.toThrow(/not_allowed/);
    await expect(begin(tripId, { user: STRANGER })).rejects.toThrow(/not_allowed/);
  });

  it("rejects a duplicate while one is running, then saves atomically", async () => {
    const id = await begin(tripId);
    await expect(begin(tripId)).rejects.toThrow(/generation_in_progress/);
    const setId = await saveRecs(id);
    expect(setId).toMatch(/[0-9a-f-]{36}/);
    // A request can only be saved once.
    await expect(saveRecs(id)).rejects.toThrow(/request_not_running/);
    const req = await asService(() => db.query<{ status: string }>("select status from public.ai_generation_requests where id = $1", [id]));
    expect(req.rows[0].status).toBe("succeeded");
    const reservation = await asService(() =>
      db.query<{ status: string }>("select status from public.ai_usage_events where request_id = $1 and kind = 'reservation'", [id]),
    );
    expect(reservation.rows[0].status).toBe("released");
  });

  it("expires abandoned runs so a crashed request doesn't block the trip", async () => {
    const id = await begin(tripId);
    await asService(() => db.query("update public.ai_generation_requests set created_at = now() - interval '11 minutes' where id = $1", [id]));
    const next = await begin(tripId);
    const old = await asService(() => db.query<{ status: string; error_code: string }>("select status, error_code from public.ai_generation_requests where id = $1", [id]));
    expect(old.rows[0]).toEqual({ status: "failed", error_code: "abandoned" });
    // The late result of the abandoned run can't land.
    await expect(saveRecs(id)).rejects.toThrow(/request_not_running/);
    await asService(() => db.query("select public.ai_fail_generation($1, 'timeout')", [next]));
  });

  it("enforces user, trip, app and spend limits", async () => {
    const trip2 = await createTrip(ORGANIZER);
    await expect(begin(trip2, { limits: { ...LIMITS, user_daily_generations: 1 } })).rejects.toThrow(/limit_user/);
    await expect(begin(trip2, { limits: { ...LIMITS, trip_daily_generations: 0 } })).rejects.toThrow(/limit_trip/);
    await expect(begin(trip2, { limits: { ...LIMITS, app_daily_generations: 1 } })).rejects.toThrow(/limit_app/);
    await expect(begin(trip2, { reserve: 20_000_000 })).rejects.toThrow(/limit_spend/);
  });

  it("counts open reservations and recorded calls against the spend limit", async () => {
    const trip3 = await createTrip(ORGANIZER);
    const limits = { ...LIMITS, app_daily_micros: 0 };
    const spent = await asService(async () => {
      const r = await db.query<{ n: string }>(
        `select coalesce(sum(case when kind = 'call' then estimated_micros when status = 'reserved' then reserved_micros else 0 end), 0) as n
           from public.ai_usage_events`,
      );
      return Number(r.rows[0].n);
    });
    limits.app_daily_micros = spent + 1_500;
    const a = await begin(trip3, { reserve: 1_000, limits });
    await expect(begin(tripId, { reserve: 1_000, limits })).rejects.toThrow(/limit_spend/);
    // Failing releases the reservation, but a recorded call still counts.
    await asService(() => db.query("select public.ai_record_call($1, 'r', 'm', false, $2)", [a, JSON.stringify({ estimated_micros: 900, input_tokens: 10 })]));
    await asService(() => db.query("select public.ai_fail_generation($1, 'malformed')", [a]));
    await expect(begin(tripId, { reserve: 1_000, limits })).rejects.toThrow(/limit_spend/);
    expect(await begin(tripId, { reserve: 500, limits })).toBeTruthy();
    await asService(() => db.query("select public.ai_fail_generation(id, 'timeout') from public.ai_generation_requests where status = 'running'"));
  });

  it("keeps usage accounting away from users", async () => {
    for (const user of [ORGANIZER, FRIEND, STRANGER, null]) {
      await expect(as(db, user, () => db.query("select * from public.ai_usage_events"))).rejects.toThrow(/permission denied/);
    }
  });
});

describe("reading results, selection and itineraries", () => {
  let recommendedId: string;
  let rejectedId: string;

  beforeAll(async () => {
    const id = await begin(tripId);
    const setId = await saveRecs(id);
    const r = await asService(() =>
      db.query<{ id: string; verdict: string }>("select id, verdict from public.recommendation_options where set_id = $1 order by position", [setId]),
    );
    recommendedId = r.rows.find((o) => o.verdict === "recommended")!.id;
    rejectedId = r.rows.find((o) => o.verdict === "rejected")!.id;
  });

  it("lets members read their trip's results, and no one else", async () => {
    for (const table of ["recommendation_sets", "recommendation_options", "plan_cost_items", "plan_sources", "ai_generation_requests"]) {
      const member = await as(db, FRIEND, () => db.query(`select * from public.${table} where trip_id = $1`, [tripId]));
      expect(member.rows.length, table).toBeGreaterThan(0);
      const stranger = await as(db, STRANGER, () => db.query(`select * from public.${table} where trip_id = $1`, [tripId]));
      expect(stranger.rows, table).toEqual([]);
      await expect(as(db, null, () => db.query(`select * from public.${table}`))).rejects.toThrow(/permission denied/);
    }
  });

  it("doesn't let members edit results", async () => {
    const r = await as(db, ORGANIZER, () =>
      db.query("update public.recommendation_options set budget_fit = 'fits' where trip_id = $1", [tripId]).catch((e: Error) => e),
    );
    expect(r).toBeInstanceOf(Error);
    await expect(as(db, ORGANIZER, () => db.query("delete from public.plan_cost_items where trip_id = $1", [tripId]))).rejects.toThrow(/permission denied/);
  });

  it("lets only the organizer select, and only a recommended option", async () => {
    await expect(as(db, FRIEND, () => db.query("select public.select_trip_option($1)", [recommendedId]))).rejects.toThrow(/not_allowed/);
    await expect(as(db, STRANGER, () => db.query("select public.select_trip_option($1)", [recommendedId]))).rejects.toThrow(/not_allowed/);
    await expect(as(db, ORGANIZER, () => db.query("select public.select_trip_option($1)", [rejectedId]))).rejects.toThrow(/option_not_recommended/);
    await as(db, ORGANIZER, () => db.query("select public.select_trip_option($1)", [recommendedId]));
    const sel = await as(db, FRIEND, () => db.query<{ option_id: string }>("select option_id from public.trip_selections where trip_id = $1", [tripId]));
    expect(sel.rows).toEqual([{ option_id: recommendedId }]);
    await expect(
      as(db, ORGANIZER, () => db.query("insert into public.trip_selections (trip_id, option_id, selected_by) values ($1, $2, $3)", [tripId, rejectedId, ORGANIZER])),
    ).rejects.toThrow(/permission denied/);
  });

  it("refuses itinerary requests for options that aren't the trip's recommended ones", async () => {
    await expect(begin(tripId, { kind: "itinerary", optionId: rejectedId })).rejects.toThrow(/invalid_option/);
    const other = await createTrip(ORGANIZER);
    await expect(begin(other, { kind: "itinerary", optionId: recommendedId })).rejects.toThrow(/invalid_option/);
  });

  it("saves itinerary versions in order without overwriting", async () => {
    const save = async () => {
      const id = await begin(tripId, { kind: "itinerary", optionId: recommendedId });
      return asService(async () => {
        const r = await db.query<{ id: string }>("select public.save_itinerary($1, $2) as id", [id, JSON.stringify(itineraryPayload)]);
        return r.rows[0].id;
      });
    };
    await save();
    await save();
    const versions = await as(db, FRIEND, () =>
      db.query<{ version: number }>("select version from public.itineraries where trip_id = $1 order by version", [tripId]),
    );
    expect(versions.rows.map((v) => v.version)).toEqual([1, 2]);
    const items = await as(db, FRIEND, () => db.query("select * from public.itinerary_items where trip_id = $1", [tripId]));
    expect(items.rows).toHaveLength(2);
    const stranger = await as(db, STRANGER, () => db.query("select * from public.itineraries"));
    expect(stranger.rows).toEqual([]);
  });

  it("rejects malformed results via constraints", async () => {
    const id = await begin(tripId);
    const bad = { ...recPayload(), sources: [{ ...sources[0], url: "javascript:alert(1)" }] };
    await expect(saveRecs(id, bad)).rejects.toThrow(/check/);
    const id2 = await (async () => {
      await asService(() => db.query("select public.ai_fail_generation($1, 'internal')", [id]));
      return begin(tripId);
    })();
    const noAmount = recPayload(["recommended"]);
    noAmount.options[0].costs = [{ ...costs[0], amount_cents: null as never, evidence: "estimated" }];
    await expect(saveRecs(id2, noAmount)).rejects.toThrow(/check/);
    await asService(() => db.query("select public.ai_fail_generation($1, 'internal')", [id2]));
  });
});

describe("grounded content (20261205000000_grounding_restrictions)", () => {
  let trip: string;
  let legacyOption: string;

  // Earlier suites used up the default daily limits for this organizer.
  const roomy = { ...LIMITS, user_daily_generations: 100, trip_daily_generations: 100 };

  beforeAll(async () => {
    trip = await createTrip(ORGANIZER);
    await addMember(trip, FRIEND);
    // Stored before research modes existed (legacy), and explicitly grounded.
    const a = await begin(trip, { limits: roomy });
    const legacySet = await saveRecs(a, recPayload(["recommended"], null));
    const r = await asService(() => db.query<{ id: string }>("select id from public.recommendation_options where set_id = $1", [legacySet]));
    legacyOption = r.rows[0].id;
    const b = await begin(trip, { limits: roomy });
    await saveRecs(b, recPayload(["recommended"], "google_search"));
    const c = await begin(trip, { kind: "itinerary", optionId: legacyOption, limits: roomy });
    await asService(() =>
      db.query("select public.save_itinerary($1, $2)", [c, JSON.stringify({ ...itineraryPayload, overview: { title: "Plan", researchMode: "google_maps" } })]),
    );
  });

  it("is hidden from every member, including the organizer, at the database", async () => {
    for (const table of ["recommendation_sets", "recommendation_options", "itineraries", "itinerary_items", "plan_cost_items", "plan_sources"]) {
      for (const user of [ORGANIZER, FRIEND]) {
        const rows = await as(db, user, () => db.query(`select * from public.${table} where trip_id = $1`, [trip]));
        expect(rows.rows, `${table} as ${user}`).toEqual([]);
      }
      // Kept for an approved cleanup, not deleted.
      const all = await asService(() => db.query(`select 1 from public.${table} where trip_id = $1`, [trip]));
      expect(all.rows.length, table).toBeGreaterThan(0);
    }
  });

  it("can't be selected to develop further", async () => {
    await expect(as(db, ORGANIZER, () => db.query("select public.select_trip_option($1)", [legacyOption]))).rejects.toThrow(/option_not_shareable/);
  });

  it("marks children from the parent, which members can't override", async () => {
    const flags = await asService(() =>
      db.query<{ shareable: boolean }>("select distinct shareable from public.plan_cost_items where trip_id = $1", [trip]),
    );
    expect(flags.rows).toEqual([{ shareable: false }]);
    await expect(
      as(db, ORGANIZER, () => db.query("update public.plan_sources set shareable = true where trip_id = $1", [trip])),
    ).rejects.toThrow(/permission denied/);
  });
});
