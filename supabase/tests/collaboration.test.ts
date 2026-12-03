import { beforeAll, describe, expect, it, vi } from "vitest";
import { as, createTestDb, signUp, type TestDb } from "./harness";

vi.mock("server-only", () => ({}));

/**
 * Authorization and integrity of collaborative decisions
 * (20261206000000_collaboration): voting, plan approval, change proposals
 * and their application, AI alternatives, inspiration and tasks.
 */

const ORG = "11111111-1111-4111-8111-111111111111";
const ANA = "22222222-2222-4222-8222-222222222222";
const BEN = "44444444-4444-4444-8444-444444444444";
const STRANGER = "33333333-3333-4333-8333-333333333333";
const LIMITS = { user_daily_generations: 100, trip_daily_generations: 100, app_daily_generations: 1000, app_daily_micros: 1e12 };

let db: TestDb;

async function svc<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role; reset request.jwt.claim.sub; set role service_role;");
  try {
    return await fn();
  } finally {
    await db.exec("reset role;");
  }
}
const one = async <T>(user: string | null, sql: string, params: unknown[] = []) =>
  (await as(db, user, () => db.query<T>(sql, params))).rows;
const svcOne = async <T>(sql: string, params: unknown[] = []) => (await svc(() => db.query<T>(sql, params))).rows;

async function createTrip(expected: number | null = null) {
  const rows = await one<{ id: string }>(ORG, "select public.create_trip('Collab', 'open', null, $1::smallint) as id", [expected]);
  return rows[0].id;
}
async function join(trip: string, user: string) {
  const [{ token }] = await one<{ token: string }>(ORG, "insert into public.trip_invitations (trip_id) values ($1) returning token", [trip]);
  await one(user, "select public.accept_trip_invitation($1)", [token]);
}
async function submit(trip: string, user: string, at = "now()") {
  await svcOne(
    `insert into public.trip_checkins (trip_id, user_id, status, answers, budget_max_cents, budget_is_hard, submitted_at)
     values ($1, $2, 'submitted', '{"nights":2}', 50000, true, ${at})
     on conflict (trip_id, user_id) do update set submitted_at = ${at}`,
    [trip, user],
  );
}
async function begin(trip: string, kind = "recommendations", user = ORG, optionId: string | null = null) {
  const [{ id }] = await svcOne<{ id: string }>(
    "select public.ai_begin_generation($1, $2, $3, '3:3:-', 3, $4, 'm', 1000, $5) as id",
    [trip, user, kind, optionId, JSON.stringify(LIMITS)],
  );
  return id;
}
const option = (title: string, verdict = "recommended") => ({
  verdict, title, destination: title, region: "CA", content: { title, researchMode: "none" }, validation: { checks: [] },
  per_person_cents: 30_000, cost_completeness: "complete", budget_fit: "fits",
  costs: [{ category: "lodging", label: "Cabin", allocation: "shared", amount_cents: 60_000, evidence: "estimated", source_refs: [], note: null }],
});
async function recommend(trip: string, titles = ["Tahoe", "Big Sur", "Yosemite"]) {
  const req = await begin(trip);
  const [{ id }] = await svcOne<{ id: string }>("select public.save_recommendation_set($1, $2) as id", [
    req, JSON.stringify({ summary: { researchMode: "none" }, sources: [], options: titles.map((t) => option(t)) }),
  ]);
  const opts = await svcOne<{ id: string; title: string }>("select id, title from public.recommendation_options where set_id = $1 order by position", [id]);
  return { setId: id, options: Object.fromEntries(opts.map((o) => [o.title, o.id])) as Record<string, string> };
}
async function buildItinerary(trip: string, optionId: string) {
  const req = await begin(trip, "itinerary", ORG, optionId);
  const [{ id }] = await svcOne<{ id: string }>("select public.save_itinerary($1, $2) as id", [
    req,
    JSON.stringify({
      status: "valid", overview: { title: "Plan", researchMode: "none" }, validation: { checks: [] },
      per_person_cents: 30_000, cost_completeness: "complete", budget_fit: "fits",
      items: [{ day: 1, date: null, position: 1, slot: "travel", kind: "travel", title: "Drive", details: "", duration_minutes: 180, optional: false, source_refs: [] }],
      costs: [{ category: "lodging", label: "Cabin", allocation: "shared", amount_cents: 60_000, evidence: "estimated", source_refs: [], note: null }],
      sources: [],
    }),
  ]);
  return id;
}
const tally = async (user: string, decision: string) =>
  (await one<{ t: Record<string, unknown> }>(user, "select public.destination_tally($1) as t", [decision]))[0].t;

beforeAll(async () => {
  db = await createTestDb();
  await signUp(db, ORG, "Maya");
  await signUp(db, ANA, "Ana");
  await signUp(db, BEN, "Ben");
  await signUp(db, STRANGER, "Sam");
});

describe("destination voting", () => {
  let trip: string;
  let rec: Awaited<ReturnType<typeof recommend>>;
  let decision: string;

  beforeAll(async () => {
    trip = await createTrip();
    await join(trip, ANA);
    await join(trip, BEN);
    rec = await recommend(trip);
  });

  it("only the organizer opens a vote, on the current set", async () => {
    await expect(one(ANA, "select public.open_destination_decision($1)", [rec.setId])).rejects.toThrow(/not_allowed/);
    await expect(one(STRANGER, "select public.open_destination_decision($1)", [rec.setId])).rejects.toThrow(/not_allowed/);
    decision = (await one<{ id: string }>(ORG, "select public.open_destination_decision($1) as id", [rec.setId]))[0].id;
    await expect(one(ORG, "select public.open_destination_decision($1)", [rec.setId])).rejects.toThrow(/decision_exists/);
  });

  it("keeps one vote per member, changeable, with secret ballots", async () => {
    await one(ANA, "select public.cast_destination_vote($1, $2)", [decision, rec.options.Tahoe]);
    await one(ANA, "select public.cast_destination_vote($1, $2)", [decision, rec.options["Big Sur"]]);
    await one(BEN, "select public.cast_destination_vote($1, $2)", [decision, rec.options["Big Sur"]]);
    const t = await tally(ORG, decision);
    expect(t).toMatchObject({ eligible: 3, responded: 2, abstained: 0, counts: { [rec.options["Big Sur"]]: 2 } });
    expect((t.responders as string[]).sort()).toEqual([ANA, BEN].sort());
    // Members see only their own ballot; strangers see nothing.
    expect(await one(ORG, "select * from public.destination_votes")).toEqual([]);
    expect(await one(ANA, "select user_id from public.destination_votes")).toEqual([{ user_id: ANA }]);
    await expect(one(STRANGER, "select public.destination_tally($1)", [decision])).rejects.toThrow(/not_allowed/);
    await expect(one(STRANGER, "select public.cast_destination_vote($1, $2)", [decision, rec.options.Tahoe])).rejects.toThrow(/not_allowed/);
    // Only recommended options of this decision's set.
    const other = await recommend(await createTrip(), ["Elsewhere"]);
    await expect(one(ANA, "select public.cast_destination_vote($1, $2)", [decision, other.options.Elsewhere])).rejects.toThrow(/invalid_option/);
    await expect(one(ANA, "insert into public.destination_votes (decision_id, trip_id, user_id) values ($1, $2, $3)", [decision, trip, ANA])).rejects.toThrow(/permission denied/);
  });

  it("can't select while the vote is open; after close, only a leading option", async () => {
    await expect(one(ORG, "select public.select_trip_option($1)", [rec.options["Big Sur"]])).rejects.toThrow(/vote_open/);
    await expect(one(ANA, "select public.close_destination_decision($1)", [decision])).rejects.toThrow(/not_allowed/);
    const [{ o }] = await one<{ o: Record<string, unknown> }>(ORG, "select public.close_destination_decision($1) as o", [decision]);
    // 2 of 3 members: a majority, not unanimous; the organizer's silence isn't a vote.
    expect(o).toMatchObject({ kind: "majority", top: 2, eligible: 3, responded: 2, leaders: [rec.options["Big Sur"]] });
    await expect(one(BEN, "select public.cast_destination_vote($1, null)", [decision])).rejects.toThrow(/decision_closed/);
    await expect(one(ORG, "select public.select_trip_option($1)", [rec.options.Tahoe])).rejects.toThrow(/option_not_leading/);
    await one(ORG, "select public.select_trip_option($1)", [rec.options["Big Sur"]]);
    const [sel] = await one<{ decision_id: string }>(ANA, "select decision_id from public.trip_selections where trip_id = $1", [trip]);
    expect(sel.decision_id).toBe(decision);
    const events = await one<{ kind: string }>(BEN, "select kind from public.decision_events where trip_id = $1 order by created_at", [trip]);
    expect(events.map((e) => e.kind)).toEqual(["vote_opened", "vote_closed", "option_selected"]);
  });

  it("reports ties, unanimity and no votes; abstentions are explicit", async () => {
    const close = async (votes: [string, string | null][]) => {
      const r = await recommend(trip);
      const d = (await one<{ id: string }>(ORG, "select public.open_destination_decision($1) as id", [r.setId]))[0].id;
      for (const [u, title] of votes) await one(u, "select public.cast_destination_vote($1, $2)", [d, title ? r.options[title] : null]);
      return (await one<{ o: { kind: string; abstained: number } }>(ORG, "select public.close_destination_decision($1) as o", [d]))[0].o;
    };
    expect((await close([[ANA, "Tahoe"], [BEN, "Big Sur"]])).kind).toBe("tie");
    expect((await close([[ANA, "Tahoe"], [BEN, "Tahoe"], [ORG, "Tahoe"]])).kind).toBe("unanimous");
    expect(await close([[ANA, null]])).toMatchObject({ kind: "no_votes", abstained: 1 });
    expect((await close([[ANA, "Tahoe"], [BEN, "Big Sur"], [ORG, null]])).kind).toBe("tie");
  });

  it("marks votes stale when a newer set replaces it, and drops a leaving member's vote", async () => {
    const r1 = await recommend(trip);
    const d = (await one<{ id: string }>(ORG, "select public.open_destination_decision($1) as id", [r1.setId]))[0].id;
    await one(BEN, "select public.cast_destination_vote($1, $2)", [d, r1.options.Tahoe]);
    await svcOne("delete from public.trip_members where trip_id = $1 and user_id = $2", [trip, BEN]);
    expect(await tally(ORG, d)).toMatchObject({ eligible: 2, responded: 0 });
    await recommend(trip);
    await expect(one(ANA, "select public.cast_destination_vote($1, $2)", [d, r1.options.Tahoe])).rejects.toThrow(/decision_stale/);
    await join(trip, BEN);
  });
});

describe("change proposals and versioned updates", () => {
  let trip: string;
  let base: string;
  const evaluation = { status: "compatible", conflicts: [] };
  const change = { ops: [{ op: "remove_item", day: 1, position: 1 }] };
  const create = (actor: string, itinerary: string, extra: object = {}) =>
    svcOne<{ id: string }>("select public.create_change_proposal($1, $2) as id", [
      actor,
      JSON.stringify({ itinerary_id: itinerary, kind: "remove_item", title: "Skip the drive", reason: "", change, evaluation, input_revision: "3:3:-", ...extra }),
    ]).then((r) => r[0].id);
  const snapshot = async () => (await svcOne<{ s: object }>("select public.planning_snapshot_of($1) as s", [trip]))[0].s;
  const payload = { input_revision: "3:3:-", participant_count: 3, status: "valid", overview: { title: "Plan", researchMode: "none" }, validation: { checks: [] }, per_person_cents: 20_000, cost_completeness: "complete", budget_fit: "fits", items: [], costs: [{ category: "lodging", label: "Cheaper cabin", allocation: "shared", amount_cents: 40_000, evidence: "estimated", note: "Traveler estimate" }] };
  const apply = async (proposal: string, actor = ANA, snap?: object) =>
    svcOne<{ id: string }>("select public.apply_change_proposal($1, $2, $3, $4) as id", [proposal, actor, JSON.stringify(snap ?? (await snapshot())), JSON.stringify(payload)]).then((r) => r[0].id);

  beforeAll(async () => {
    trip = await createTrip();
    await join(trip, ANA);
    await join(trip, BEN);
    for (const u of [ORG, ANA, BEN]) await submit(trip, u);
    const r = await recommend(trip);
    await one(ORG, "select public.select_trip_option($1)", [r.options.Tahoe]);
    base = await buildItinerary(trip, r.options.Tahoe);
  });

  it("are created only by the server for members, idempotently", async () => {
    await expect(one(ANA, "select public.create_change_proposal($1, $2)", [ANA, "{}"])).rejects.toThrow(/permission denied/);
    await expect(one(ANA, "insert into public.change_proposals (trip_id) values ($1)", [trip])).rejects.toThrow(/permission denied/);
    await expect(create(STRANGER, base)).rejects.toThrow(/not_allowed/);
    const key = "99999999-9999-4999-8999-999999999999";
    const a = await create(ANA, base, { client_key: key });
    expect(await create(ANA, base, { client_key: key })).toBe(a);
    const responses = await one<{ user_id: string; response: string }>(BEN, "select user_id, response from public.proposal_responses where proposal_id = $1", [a]);
    expect(responses).toEqual([{ user_id: ANA, response: "approve" }]);
    await expect(one(STRANGER, "select * from public.change_proposals where trip_id = $1", [trip])).resolves.toEqual([]);
  });

  it("apply only after every member approves, against unchanged inputs", async () => {
    const p = await create(ANA, base);
    const rival = await create(BEN, base);
    await expect(one(ANA, "select public.apply_change_proposal($1, $2, '{}', '{}')", [p, ANA])).rejects.toThrow(/permission denied/);
    await expect(apply(p)).rejects.toThrow(/approvals_missing/);
    await one(BEN, "select public.respond_to_proposal($1, 'approve', null)", [p]);
    await one(ORG, "select public.respond_to_proposal($1, 'request_changes', 'Too far')", [p]);
    await expect(apply(p)).rejects.toThrow(/approvals_missing/);
    await expect(one(STRANGER, "select public.respond_to_proposal($1, 'approve', null)", [p])).rejects.toThrow(/not_allowed/);
    await one(ORG, "select public.respond_to_proposal($1, 'approve', null)", [p]);

    // A traveler updated their check-in after the server evaluated the change.
    const stale = await snapshot();
    await submit(trip, BEN, "now() + interval '1 second'");
    await expect(apply(p, ANA, stale)).rejects.toThrow(/inputs_changed/);

    const v2 = await apply(p);
    expect(await apply(p)).toBe(v2); // duplicate submission
    const versions = await one<{ version: number; proposal_id: string | null }>(BEN, "select version, proposal_id from public.itineraries where trip_id = $1 order by version", [trip]);
    expect(versions).toEqual([{ version: 1, proposal_id: null }, { version: 2, proposal_id: p }]);
    const costs = await one<{ label: string }>(BEN, "select label from public.plan_cost_items where itinerary_id = $1", [v2]);
    expect(costs).toEqual([{ label: "Cheaper cabin" }]);
    // The previous version is kept; the rival on version 1 can't overwrite version 2.
    expect(await one(ANA, "select 1 from public.itinerary_items where itinerary_id = $1", [base])).toHaveLength(1);
    const [r] = await one<{ status: string }>(ANA, "select status from public.change_proposals where id = $1", [rival]);
    expect(r.status).toBe("superseded");
    await expect(one(ORG, "select public.respond_to_proposal($1, 'approve', null)", [rival])).rejects.toThrow(/proposal_closed|proposal_stale/);
    await expect(create(ANA, base)).rejects.toThrow(/version_not_current/);
  });

  it("closes on rejection; only the proposer withdraws", async () => {
    const [{ id: latest }] = await svcOne<{ id: string }>("select id from public.itineraries where trip_id = $1 order by version desc limit 1", [trip]);
    const p = await create(BEN, latest);
    await expect(one(ANA, "select public.withdraw_proposal($1)", [p])).rejects.toThrow(/not_allowed/);
    const q = await create(BEN, latest);
    await one(BEN, "select public.withdraw_proposal($1)", [q]);
    await one(ANA, "select public.respond_to_proposal($1, 'reject', 'Prefer the original')", [p]);
    await expect(apply(p, BEN)).rejects.toThrow(/proposal_closed/);
  });

  it("plan approval needs every member, on the current version, and everyone expected", async () => {
    const [{ id: latest }] = await svcOne<{ id: string }>("select id from public.itineraries where trip_id = $1 order by version desc limit 1", [trip]);
    const ok = { approvable: true, fit: "fits", completeness: "complete" };
    const respond = async (actor: string, itinerary: string, response = "approve", assessment: object = ok, snap?: object) =>
      svcOne("select public.respond_to_plan($1, $2, $3, $4, $5)", [itinerary, actor, response, JSON.stringify(snap ?? (await snapshot())), JSON.stringify(assessment)]);
    const state = (user: string, itinerary: string) =>
      one<{ s: { group_approved: boolean; approved: number; responses: { user_id: string; current: boolean }[] } }>(user, "select public.plan_approval_state($1) as s", [itinerary]).then((r) => r[0].s);

    // Members can't record approvals themselves: only through the server's checks.
    await expect(one(ANA, "select public.respond_to_plan($1, $2, 'approve', '{}', '{\"approvable\": true}')", [latest, ANA])).rejects.toThrow(/permission denied/);
    await expect(one(ANA, "insert into public.plan_approvals (itinerary_id, trip_id, user_id, response, input_revision) values ($1, $2, $3, 'approve', 'x')", [latest, trip, ANA])).rejects.toThrow(/permission denied/);
    await expect(one(ANA, "update public.plan_approvals set response = 'approve'")).rejects.toThrow(/permission denied/);
    await expect(one(STRANGER, "select public.plan_approval_state($1)", [latest])).rejects.toThrow(/not_allowed/);

    await expect(respond(ANA, base)).rejects.toThrow(/version_not_current/);
    await expect(respond(STRANGER, latest)).rejects.toThrow(/not_allowed/);
    await expect(respond(ANA, latest, "approve", { ...ok, approvable: false })).rejects.toThrow(/plan_not_approvable/);
    await expect(respond(ANA, latest, "approve", {})).rejects.toThrow(/plan_not_approvable/);
    await expect(respond(ANA, latest, "approve", ok, { member_count: 3, submitted_count: 3, last_submitted_at: "2020-01-01T00:00:00Z" })).rejects.toThrow(/inputs_changed/);
    // Asking for changes never needs the plan to pass.
    await respond(ANA, latest, "request_changes", { approvable: false });

    for (const u of [ORG, ANA]) await respond(u, latest);
    const approved = () => one(ANA, "select 1 from public.decision_events where kind = 'plan_approved' and subject_id = $1", [latest]);
    expect(await approved()).toHaveLength(0);
    expect((await state(ANA, latest)).group_approved).toBe(false);
    await respond(BEN, latest);
    expect(await approved()).toHaveLength(1);
    expect(await state(BEN, latest)).toMatchObject({ group_approved: true, approved: 3 });

    // A check-in update makes every earlier response stale: approval must be given again.
    await submit(trip, ANA, "now() + interval '1 minute'");
    const after = await state(ORG, latest);
    expect(after).toMatchObject({ group_approved: false, approved: 0 });
    expect(after.responses.every((r) => !r.current)).toBe(true);
    for (const u of [ORG, ANA, BEN]) await respond(u, latest);
    expect(await state(ORG, latest)).toMatchObject({ group_approved: true });
    expect(await approved()).toHaveLength(2);

    // With an invited traveler still to join, unanimity among those joined isn't group approval.
    const t2 = await createTrip(3);
    await join(t2, ANA);
    for (const u of [ORG, ANA]) await submit(t2, u);
    const r = await recommend(t2);
    await one(ORG, "select public.select_trip_option($1)", [r.options.Tahoe]);
    const it2 = await buildItinerary(t2, r.options.Tahoe);
    const s2 = (await svcOne<{ s: object }>("select public.planning_snapshot_of($1) as s", [t2]))[0].s;
    for (const u of [ORG, ANA]) await respond(u, it2, "approve", ok, s2);
    expect(await one(ANA, "select 1 from public.decision_events where kind = 'plan_approved' and subject_id = $1", [it2])).toHaveLength(0);
    expect((await state(ANA, it2)).group_approved).toBe(false);
  });

  it("AI alternatives: any member may request; suggestions apply only after adoption and approval", async () => {
    const [{ id: latest }] = await svcOne<{ id: string }>("select id from public.itineraries where trip_id = $1 order by version desc limit 1", [trip]);
    const parent = await create(BEN, latest);
    await expect(begin(trip, "recommendations", ANA)).rejects.toThrow(/not_allowed/);
    await expect(begin(trip, "alternative", STRANGER)).rejects.toThrow(/not_allowed/);
    const req = await begin(trip, "alternative", ANA);
    const [{ n }] = await svcOne<{ n: number }>("select public.save_alternatives($1, $2, $3) as n", [
      req, parent, JSON.stringify({ goal: "cheaper", alternatives: [{ title: "Cheaper stay", reason: "Lower cost", change, evaluation }] }),
    ]);
    expect(n).toBe(1);
    const [alt] = await one<{ id: string; status: string; proposed_by: string }>(BEN, "select id, status, proposed_by from public.change_proposals where parent_id = $1", [parent]);
    expect(alt.status).toBe("suggested");
    await expect(one(BEN, "select public.respond_to_proposal($1, 'approve', null)", [alt.id])).rejects.toThrow(/proposal_closed/);
    await expect(apply(alt.id)).rejects.toThrow(/proposal_closed/);
    await one(BEN, "select public.adopt_alternative($1)", [alt.id]);
    const [adopted] = await one<{ status: string; proposed_by: string }>(ANA, "select status, proposed_by from public.change_proposals where id = $1", [alt.id]);
    expect(adopted).toEqual({ status: "open", proposed_by: BEN });
    await expect(apply(alt.id)).rejects.toThrow(/approvals_missing/);
    const [{ status }] = await svcOne<{ status: string }>("select status from public.ai_usage_events where request_id = $1 and kind = 'reservation'", [req]);
    expect(status).toBe("released");
  });
});

describe("inspiration", () => {
  let trip: string;
  const add = (user: string, url: string, platform: string, key = url) =>
    one<{ id: string }>(user, "insert into public.inspiration_items (trip_id, url, url_key, platform, place) values ($1, $2, $3, $4, 'Big Sur') returning id", [trip, url, key, platform]);

  beforeAll(async () => {
    trip = await createTrip();
    await join(trip, ANA);
  });

  it("members share links as themselves; others can't", async () => {
    const [item] = await add(ANA, "https://www.tiktok.com/@a/video/1", "tiktok");
    expect(await one(ORG, "select place from public.inspiration_items where id = $1", [item.id])).toEqual([{ place: "Big Sur" }]);
    await expect(add(STRANGER, "https://example.com/x", "web")).rejects.toThrow(/row-level security/);
    expect(await one(STRANGER, "select * from public.inspiration_items")).toEqual([]);
    await expect(
      one(ANA, "insert into public.inspiration_items (trip_id, added_by, url, url_key, platform) values ($1, $2, 'https://a.com', 'a.com', 'web')", [trip, ORG]),
    ).rejects.toThrow(/row-level security/);
  });

  it("rejects unsafe or mislabeled links and duplicates", async () => {
    await expect(add(ANA, "javascript:alert(1)", "web")).rejects.toThrow(/check/);
    await expect(add(ANA, "http://example.com", "web")).rejects.toThrow(/check/);
    await expect(add(ANA, "https://example.com/tiktok.com", "tiktok")).rejects.toThrow(/check/);
    await expect(add(ANA, "https://www.youtube.com/watch?v=1", "web")).rejects.toThrow(/check/);
    await add(ANA, "https://youtu.be/abc", "youtube");
    await expect(add(ORG, "https://youtu.be/abc?si=x", "youtube", "https://youtu.be/abc")).rejects.toThrow(/duplicate/);
  });

  it("only the adder removes an item; interest is per member, on the item's own trip", async () => {
    const [item] = await add(ANA, "https://www.instagram.com/p/xyz", "instagram");
    await one(ORG, "delete from public.inspiration_items where id = $1", [item.id]);
    expect(await one(ANA, "select 1 from public.inspiration_items where id = $1", [item.id])).toHaveLength(1);
    await one(ORG, "insert into public.inspiration_interest (item_id, trip_id) values ($1, $2)", [item.id, trip]);
    await expect(one(ORG, "insert into public.inspiration_interest (item_id, trip_id, user_id) values ($1, $2, $3)", [item.id, trip, ANA])).rejects.toThrow(/row-level security/);
    const other = await createTrip();
    await expect(one(ORG, "insert into public.inspiration_interest (item_id, trip_id) values ($1, $2)", [item.id, other])).rejects.toThrow(/invalid_item/);
    await one(ANA, "update public.inspiration_items set use_in_planning = true where id = $1", [item.id]);
    await expect(one(ANA, "update public.inspiration_items set added_by = $2 where id = $1", [item.id, ORG])).rejects.toThrow(/permission denied/);
    await one(ANA, "delete from public.inspiration_items where id = $1", [item.id]);
    expect(await one(ANA, "select 1 from public.inspiration_items where id = $1", [item.id])).toHaveLength(0);
  });
});

describe("booking tasks", () => {
  let trip: string;
  beforeAll(async () => {
    trip = await createTrip();
    await join(trip, ANA);
    await join(trip, BEN);
  });

  it("members coordinate; only creator, assignee or organizer edit", async () => {
    const [task] = await one<{ id: string }>(ANA, "insert into public.trip_tasks (trip_id, category, title, assignee) values ($1, 'lodging', 'Book the cabin', $2) returning id", [trip, BEN]);
    await expect(one(ANA, "insert into public.trip_tasks (trip_id, category, title, assignee) values ($1, 'other', 'x', $2)", [trip, STRANGER])).rejects.toThrow(/foreign key/);
    await expect(one(STRANGER, "insert into public.trip_tasks (trip_id, category, title) values ($1, 'other', 'x')", [trip])).rejects.toThrow(/row-level security|foreign key/);
    expect(await one(STRANGER, "select * from public.trip_tasks")).toEqual([]);
    // Ben (assignee) marks it booked and reports the amount; Ana created it; the organizer can too.
    await one(BEN, "update public.trip_tasks set status = 'booked', reported_cents = 41000 where id = $1", [task.id]);
    const unrelated = await one<{ id: string }>(ORG, "insert into public.trip_tasks (trip_id, category, title) values ($1, 'transport', 'Car') returning id", [trip]);
    await one(ANA, "update public.trip_tasks set status = 'done' where id = $1", [unrelated[0].id]);
    expect(await one(ANA, "select status from public.trip_tasks where id = $1", [unrelated[0].id])).toEqual([{ status: "todo" }]);
    await expect(one(BEN, "update public.trip_tasks set created_by = $2 where id = $1", [task.id, BEN])).rejects.toThrow(/permission denied/);
    await one(BEN, "delete from public.trip_tasks where id = $1", [task.id]);
    expect(await one(ANA, "select status from public.trip_tasks where id = $1", [task.id])).toEqual([{ status: "booked" }]);
    await one(ORG, "delete from public.trip_tasks where id = $1", [task.id]);
    expect(await one(ANA, "select 1 from public.trip_tasks where id = $1", [task.id])).toEqual([]);
  });
});

describe("the app's applied-version payload round-trips through apply_change_proposal", () => {
  it("stores exactly the plan computed by the domain code, readable by members", async () => {
    const { appliedVersionPayload, groupOf } = await import("@/server/collaboration/service");
    const { evaluateChange } = await import("@/domain/proposals/reconcile");
    const { participant } = await import("@/test/planning-fixtures");

    const trip = await createTrip();
    await join(trip, ANA);
    for (const u of [ORG, ANA]) await submit(trip, u);
    const r = await recommend(trip);
    await one(ORG, "select public.select_trip_option($1)", [r.options.Tahoe]);
    const baseId = await buildItinerary(trip, r.options.Tahoe);

    const base = {
      id: baseId, title: "Plan", overview: "", mealPlan: "", needsAddressed: [], verificationNeeded: [], checks: [],
      days: [{ day: 1, date: null, theme: "Go" }],
      items: [{ day: 1, date: null, position: 1, slot: "travel" as const, kind: "travel" as const, title: "Drive", details: "", durationMinutes: 180, optional: false, sourceRefs: [] }],
      costs: [{ category: "lodging" as const, label: "Cabin", allocation: "shared" as const, amountCents: 60_000, evidence: "estimated" as const, sourceRefs: [] }],
    };
    const change = {
      ops: [
        { op: "add_item" as const, day: 1, item: { slot: "afternoon" as const, kind: "activity" as const, title: "Kayak", details: "", durationMinutes: 120 } },
        { op: "set_cost" as const, replaces: null, line: { category: "activities" as const, label: "Kayak rental", allocation: "per_person" as const, amountCents: 4_500 } },
      ],
    };
    const [{ s }] = await svcOne<{ s: { member_count: number; submitted_count: number; last_submitted_at: string } }>(
      "select public.planning_snapshot_of($1) as s", [trip],
    );
    const group = groupOf({
      trip: { destinationMode: "open", destination: null, expectedGroupSize: null },
      snapshot: { memberCount: s.member_count, submittedCount: s.submitted_count, lastSubmittedAt: new Date(s.last_submitted_at).toISOString() },
      participants: [participant({ budgetDollars: 800 }), participant({ budgetDollars: 900 })],
    })!;
    const result = evaluateChange({ base: { days: base.days, items: base.items, costs: base.costs }, change, author: "traveler", constraints: group.gc, notCheckedIn: group.notCheckedIn });
    if (!result.ok) throw new Error(result.error);

    const [{ id: proposal }] = await svcOne<{ id: string }>("select public.create_change_proposal($1, $2) as id", [
      ANA,
      JSON.stringify({ itinerary_id: baseId, kind: "add_item", title: "Kayak", reason: "", change, evaluation: result.evaluation, input_revision: "x" }),
    ]);
    await one(ORG, "select public.respond_to_proposal($1, 'approve', '')", [proposal]);
    const payload = appliedVersionPayload(base as never, result.plan, result.evaluation, group, { id: proposal, title: "Kayak" });
    const [{ id: v2 }] = await svcOne<{ id: string }>("select public.apply_change_proposal($1, $2, $3, $4) as id", [
      proposal, ORG, JSON.stringify(s), JSON.stringify(payload),
    ]);

    const [it] = await one<{ version: number; per_person_cents: number; overview: { researchMode: string; lastChange: { title: string } } }>(
      ANA, "select version, per_person_cents, overview from public.itineraries where id = $1", [v2],
    );
    expect(it).toMatchObject({ version: 2, per_person_cents: result.evaluation.after.perPersonCents, overview: { researchMode: "none", lastChange: { title: "Kayak" } } });
    const items = await one<{ title: string; position: number }>(ANA, "select title, position from public.itinerary_items where itinerary_id = $1 order by position", [v2]);
    expect(items).toEqual(result.plan.items.map((i) => ({ title: i.title, position: i.position })));
    expect(items.map((i) => i.title)).toEqual(["Drive", "Kayak"]);
    const costs = await one<{ label: string; evidence: string }>(ANA, "select label, evidence from public.plan_cost_items where itinerary_id = $1 order by position", [v2]);
    expect(costs).toEqual([{ label: "Cabin", evidence: "estimated" }, { label: "Kayak rental", evidence: "estimated" }]);
    // The base version is kept, unchanged.
    expect(await one(ANA, "select count(*)::int as n from public.itinerary_items where itinerary_id = $1", [baseId])).toEqual([{ n: 1 }]);
  });
});
