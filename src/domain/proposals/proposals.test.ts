import { describe, expect, it } from "vitest";
import { approvalStatus, describeApproval, describeOutcome, outcomeOf } from "@/domain/decisions/voting";
import { ideasForPlanning, parseInspirationLink } from "@/domain/inspiration/links";
import { buildGroupConstraints } from "@/domain/planning/constraints";
import type { CostLine } from "@/domain/planning/costs";
import { OPEN_TRIP, participant } from "@/test/planning-fixtures";
import { applyChange, changeSchema, describeOp, type Change, type PlanState } from "./change";
import { assessPlan, checksForAppliedPlan, evaluateChange } from "./reconcile";

// ---------------------------------------------------------------------------
// Fixtures: a 3-day plan for two travelers
// ---------------------------------------------------------------------------

const line = (category: CostLine["category"], label: string, amountCents: number | null, allocation: CostLine["allocation"] = "shared"): CostLine => ({
  category,
  label,
  allocation,
  amountCents,
  evidence: amountCents === null ? "unknown" : "estimated",
  sourceRefs: [],
});

const item = (day: number, position: number, kind: PlanState["items"][number]["kind"], slot: PlanState["items"][number]["slot"], title: string, durationMinutes = 120) => ({
  day,
  date: null,
  position,
  slot,
  kind,
  title,
  details: "",
  durationMinutes,
  optional: false,
});

const BASE: PlanState = {
  days: [
    { day: 1, date: "2027-03-06" },
    { day: 2, date: "2027-03-07" },
    { day: 3, date: "2027-03-08" },
  ],
  items: [
    item(1, 1, "travel", "travel", "Drive up", 180),
    item(1, 2, "stay", "overnight", "Cabin", 0),
    item(2, 1, "activity", "morning", "Redwoods walk"),
    item(2, 2, "meal", "afternoon", "Picnic", 60),
    item(2, 3, "stay", "overnight", "Cabin", 0),
    item(3, 1, "activity", "morning", "Beach stroll", 60),
    item(3, 2, "travel", "travel", "Drive home", 180),
  ],
  // Per person, 2 travelers: 60 + 300 + 90 + 20 = $470.
  costs: [
    line("transport", "Gas", 12_000),
    line("lodging", "Cabin, 2 nights", 60_000),
    line("food", "Groceries and meals", 9_000, "per_person"),
    line("contingency", "Buffer", 4_000),
  ],
};

// Two travelers; one has a firm $500 limit (private), the other a soft $700.
const group = (overrides: Parameters<typeof participant>[0] = {}) =>
  buildGroupConstraints(OPEN_TRIP, [
    participant({ budgetDollars: 500, budgetIsHard: true, ...overrides }),
    participant({ budgetDollars: 700, budgetIsHard: false }),
  ]);
const GC = group();

const evaluate = (change: Change, gc = GC, notCheckedIn = 0) => {
  const r = evaluateChange({ base: BASE, change: changeSchema.parse(change), author: "traveler", constraints: gc, notCheckedIn });
  if (!r.ok) throw new Error(r.error);
  return r;
};

const upgradeStay = (lodgingCents: number | null): Change => ({
  ops: [
    { op: "replace_item", day: 1, position: 2, item: { slot: "overnight", kind: "stay", title: "Lodge with a hot tub", details: "", durationMinutes: 0, stayType: "rental" } },
    { op: "set_cost", replaces: { category: "lodging", label: "Cabin, 2 nights" }, line: { category: "lodging", label: "Lodge, 2 nights", allocation: "shared", amountCents: lodgingCents } },
  ],
});

// ---------------------------------------------------------------------------

describe("applying a change", () => {
  it("replaces, adds and removes items by their base positions, renumbering each day", () => {
    const r = applyChange(
      BASE,
      changeSchema.parse({
        ops: [
          { op: "remove_item", day: 2, position: 1 },
          { op: "replace_item", day: 2, position: 2, item: { slot: "afternoon", kind: "meal", title: "Taqueria lunch", details: "", durationMinutes: 60 } },
          { op: "add_item", day: 3, item: { slot: "afternoon", kind: "activity", title: "Kayaking", details: "", durationMinutes: 90 } },
        ],
      }),
      "traveler",
    );
    if (!r.ok) throw new Error(r.error);
    const day = (d: number) => r.plan.items.filter((i) => i.day === d).map((i) => [i.position, i.title]);
    expect(day(2)).toEqual([[1, "Taqueria lunch"], [2, "Cabin"]]);
    // Added before the trip home, not after it.
    expect(day(3)).toEqual([[1, "Beach stroll"], [2, "Kayaking"], [3, "Drive home"]]);
    // The base is untouched (versions are immutable).
    expect(BASE.items.filter((i) => i.day === 2)).toHaveLength(3);
  });

  it("changes cost lines and labels who estimated them; an unknown amount stays unknown", () => {
    const r = applyChange(BASE, changeSchema.parse(upgradeStay(null)), "ai");
    if (!r.ok) throw new Error(r.error);
    const lodge = r.plan.costs.find((c) => c.category === "lodging")!;
    expect(lodge).toMatchObject({ label: "Lodge, 2 nights", amountCents: null, evidence: "unknown", note: "AI-suggested estimate, via an approved change." });
  });

  it("refuses changes to items, days or cost lines that don't exist", () => {
    const bad = (ops: unknown[]) => {
      const r = applyChange(BASE, changeSchema.parse({ ops }), "traveler");
      return r.ok ? null : r.error;
    };
    expect(bad([{ op: "remove_item", day: 9, position: 1 }])).toBe("unknown_day");
    expect(bad([{ op: "remove_item", day: 2, position: 7 }])).toBe("unknown_item");
    expect(bad([{ op: "remove_item", day: 2, position: 1 }, { op: "remove_item", day: 2, position: 1 }])).toBe("unknown_item");
    expect(bad([{ op: "remove_cost", target: { category: "fees", label: "Taxes" } }])).toBe("unknown_cost");
    expect(bad([{ op: "set_cost", replaces: null, line: { category: "transport", label: "gas", allocation: "shared", amountCents: 1 } }])).toBe("duplicate_cost");
  });

  it("validates operations strictly", () => {
    expect(changeSchema.safeParse({ ops: [] }).success).toBe(false);
    expect(changeSchema.safeParse({ ops: [{ op: "set_cost", replaces: null, line: { category: "fees", label: "x", allocation: "shared", amountCents: -5 } }] }).success).toBe(false);
    expect(changeSchema.safeParse({ ops: [{ op: "rewrite_everything" }] }).success).toBe(false);
  });

  it("describes operations for the group", () => {
    const [replace, cost] = changeSchema.parse(upgradeStay(80_000)).ops;
    expect(describeOp(replace, BASE)).toBe("Day 1: replace “Cabin” with “Lodge with a hot tub”");
    expect(describeOp(cost, BASE)).toBe("Change the “Cabin, 2 nights” estimate to $800 for the group");
  });
});

describe("reconciliation", () => {
  it("computes before and after costs per traveler and per category", () => {
    const { evaluation: e } = evaluate(upgradeStay(70_000));
    expect(e.before).toMatchObject({ perPersonCents: 47_000, groupTotalCents: 94_000, fit: "fits" });
    expect(e.after).toMatchObject({ perPersonCents: 52_000, groupTotalCents: 104_000 });
    expect(e.categories.find((c) => c.category === "lodging")).toMatchObject({ beforeCents: 30_000, afterCents: 35_000 });
  });

  it("blocks a change over a private firm budget, without revealing it", () => {
    const { evaluation: e } = evaluate(upgradeStay(70_000));
    expect(e.status).toBe("conflict");
    const hard = e.conflicts.find((c) => c.code === "hard_budget")!;
    expect(hard.severity).toBe("blocking");
    // Nothing about the $500 limit, the $20 overage or who set it.
    const text = JSON.stringify(e.conflicts);
    expect(text).not.toMatch(/\$|500|20\b|Maya|Ana|cheaper by|reduce by|raise/i);
  });

  it("is compatible when the change fits everyone, and uses only the latest constraints", () => {
    expect(evaluate(upgradeStay(64_000)).evaluation.status).toBe("compatible");
    // The traveler raises their own firm budget: the same change now fits.
    expect(evaluate(upgradeStay(70_000), group({ budgetDollars: 600 })).evaluation.status).not.toBe("conflict");
  });

  it("never treats unknown costs as affordable", () => {
    const { evaluation: e } = evaluate(upgradeStay(null));
    expect(e.after.fit).toBe("unknown");
    expect(e.after.completeness).toBe("partial");
    expect(e.status).toBe("needs_attention");
    expect(e.conflicts.map((c) => c.code)).toContain("costs_unknown");
    expect(e.unknowns).toEqual(["Lodge, 2 nights"]);
  });

  it("flags a removed buffer, a busier day and missing travel", () => {
    const { evaluation: e } = evaluate({
      ops: [
        { op: "remove_cost", target: { category: "contingency", label: "Buffer" } },
        ...["Kayak", "Wine tasting", "Museum"].map((title) => ({ op: "add_item" as const, day: 2, item: { slot: "afternoon" as const, kind: "activity" as const, title, details: "", durationMinutes: 60 } })),
        { op: "remove_item", day: 3, position: 2 },
      ],
    });
    expect(e.conflicts.map((c) => c.code).sort()).toEqual(["contingency_removed", "missing_travel", "pace"]);
    expect(e.status).toBe("needs_attention");
  });

  it("enforces hard travel and stay requirements, and warns on preferences", () => {
    const strict = group({ transportModes: ["drive"], nonNegotiables: ["transport_modes", "travel_time", "stay_types"], maxTravelHours: 2, stayTypes: ["rental"] });
    const travel = (mode: "fly" | "drive", hours: number): Change => ({
      ops: [{ op: "replace_item", day: 1, position: 1, item: { slot: "travel", kind: "travel", title: "Getting there", details: "", durationMinutes: 60, transportMode: mode, oneWayHours: hours } }],
    });
    expect(evaluate(travel("fly", 1), strict).evaluation.conflicts.map((c) => [c.code, c.severity])).toContainEqual(["transport_mode", "blocking"]);
    expect(evaluate(travel("drive", 3), strict).evaluation.conflicts.map((c) => [c.code, c.severity])).toContainEqual(["travel_time", "blocking"]);
    const hotel: Change = { ops: [{ op: "replace_item", day: 1, position: 2, item: { slot: "overnight", kind: "stay", title: "Hotel", details: "", durationMinutes: 0, stayType: "hotel" } }] };
    expect(evaluate(hotel, strict).evaluation.status).toBe("conflict");
    expect(evaluate({ ops: [{ ...hotel.ops[0], item: { ...(hotel.ops[0] as { item: object }).item, stayType: "hostel" } }] } as Change).evaluation.conflicts.map((c) => c.code)).toContain("stay_type_preferred");
  });

  it("asks to confirm the group's needs without saying who has them", () => {
    const needs = buildGroupConstraints(OPEN_TRIP, [participant({ dietary: ["vegetarian"], accessibility: ["step_free"] }), participant()]);
    const r = evaluateChange({
      base: BASE,
      change: changeSchema.parse({ ops: [{ op: "replace_item", day: 2, position: 2, item: { slot: "afternoon", kind: "meal", title: "BBQ joint", details: "", durationMinutes: 60 } }] }),
      author: "traveler",
      constraints: needs,
      notCheckedIn: 1,
    });
    if (!r.ok) throw new Error(r.error);
    const dietary = r.evaluation.conflicts.find((c) => c.code === "dietary")!;
    expect(dietary.detail).toMatch(/Vegetarian/);
    expect(dietary.detail).toMatch(/not verified|Nothing here is verified/);
    expect(r.evaluation.conflicts.find((c) => c.code === "not_checked_in")?.severity).toBe("info");
  });

  it("doesn't flag a day as overscheduled for a long overnight stay or free time, but does for real scheduled time", () => {
    const night: Change = {
      ops: [
        { op: "replace_item", day: 2, position: 3, item: { slot: "overnight", kind: "stay", title: "Cabin", details: "", durationMinutes: 480, stayType: "rental" } },
        { op: "add_item", day: 2, item: { slot: "afternoon", kind: "free_time", title: "Downtime", details: "", durationMinutes: 600 } },
      ],
    };
    expect(evaluate(night).evaluation.conflicts.map((c) => c.code)).not.toContain("day_overfull");
    const longDinner: Change = { ops: [{ op: "add_item", day: 2, item: { slot: "evening", kind: "meal", title: "Tasting menu", details: "", durationMinutes: 720 } }] };
    // Day 2: 120 + 60 + 720 = 900 scheduled minutes.
    expect(evaluate(longDinner).evaluation.conflicts.map((c) => c.code)).toContain("day_overfull");
  });

  it("re-checks a stored pace failure before blocking approval, and keeps other failures blocking", () => {
    const withNights: PlanState = { ...BASE, items: BASE.items.map((i) => (i.kind === "stay" ? { ...i, durationMinutes: 480 } : i)) };
    const pace = { id: "pace", label: "Pace", status: "violated" as const, detail: "Day 1, 2 are too full" };
    const assess = (plan: PlanState, storedChecks: Parameters<typeof assessPlan>[0]["storedChecks"]) =>
      assessPlan({ plan, status: "needs_review", storedChecks, constraints: GC });

    // An itinerary stored as failing pace only because nights were counted is approvable now.
    expect(assess(withNights, [pace]).approvable).toBe(true);

    // A genuinely overscheduled day still blocks.
    const r = evaluate({ ops: [{ op: "add_item", day: 2, item: { slot: "evening", kind: "meal", title: "Tasting menu", details: "", durationMinutes: 720 } }] });
    const overfull = assess(r.plan, [pace]);
    expect(overfull.approvable).toBe(false);
    expect(overfull.blocking.map((c) => c.code)).toContain("plan_check_failed");

    // Too many planned activities (4, over the group's limit of 3) still blocks.
    const busyGc = GC;
    const busy = evaluate({
      ops: [1, 2, 3].map((n) => ({ op: "add_item" as const, day: 2, item: { slot: "afternoon" as const, kind: "activity" as const, title: `Stop ${n}`, details: "", durationMinutes: 30 } })),
    }, busyGc);
    expect(assessPlan({ plan: busy.plan, status: "needs_review", storedChecks: [pace], constraints: busyGc }).approvable).toBe(false);

    // Any other stored failure still blocks, even when pace now passes.
    const dates = { id: "dates", label: "Dates", status: "violated" as const, detail: "x" };
    expect(assess(withNights, [pace, dates]).approvable).toBe(false);
    const budget = { id: "budget", label: "Budget", status: "violated" as const, detail: "x" };
    expect(assess(withNights, [pace, budget]).approvable).toBe(false);
    // A plan flagged for review with no recorded reason still blocks.
    expect(assess(withNights, []).approvable).toBe(false);
  });

  it("recomputes budget, pace and travel checks for the applied version", () => {
    const r = evaluate(upgradeStay(64_000));
    const checks = checksForAppliedPlan([{ id: "need:vegetarian", label: "Vegetarian", status: "planned", detail: "x" }, { id: "budget", label: "Budget", status: "unresolved", detail: "old" }], r.plan, GC);
    expect(checks.map((c) => c.id)).toEqual(["need:vegetarian", "pace", "travel", "budget"]);
    expect(checks.find((c) => c.id === "budget")?.status).toBe("validated");
  });
});

describe("decision policy", () => {
  const t = (counts: Record<string, number>, eligible: number, abstained = 0) => ({
    eligible,
    responded: Object.values(counts).reduce((a, b) => a + b, 0) + abstained,
    abstained,
    counts,
  });
  const title = (id: string) => id.toUpperCase();

  it("never calls a majority agreement; silence is not a vote", () => {
    expect(outcomeOf(t({ a: 3 }, 3)).kind).toBe("unanimous");
    const majority = outcomeOf(t({ a: 2 }, 3));
    expect(majority.kind).toBe("majority");
    expect(describeOutcome(majority, title, true)).toMatch(/Not everyone agreed/);
    // 2 of 5 with three silent: the most votes, not a majority of the group.
    expect(outcomeOf(t({ a: 2, b: 1 }, 5)).kind).toBe("plurality");
    expect(outcomeOf(t({ a: 1, b: 1 }, 2)).kind).toBe("tie");
    expect(outcomeOf(t({}, 3, 2)).kind).toBe("no_votes");
  });

  it("requires explicit approval from every member and everyone expected", () => {
    expect(approvalStatus({ members: 3, approvals: 2, changesRequested: 0, expected: null }).state).toBe("waiting");
    expect(approvalStatus({ members: 3, approvals: 2, changesRequested: 1, expected: null }).state).toBe("changes_requested");
    const invites = approvalStatus({ members: 2, approvals: 2, changesRequested: 0, expected: 4 });
    expect(invites.state).toBe("waiting_for_invites");
    expect(describeApproval(invites)).toMatch(/2 invited travelers haven’t joined/);
    expect(approvalStatus({ members: 2, approvals: 2, changesRequested: 0, expected: 2 }).state).toBe("approved");
  });
});

describe("inspiration links", () => {
  const parse = (s: string) => parseInspirationLink(s);

  it("accepts https links and labels the platform from the host", () => {
    expect(parse("https://www.tiktok.com/@trip/video/123?is_from_webapp=1&sender_device=pc")).toMatchObject({ ok: true, link: { platform: "tiktok", url: "https://www.tiktok.com/@trip/video/123", urlKey: "tiktok.com/@trip/video/123" } });
    expect(parse("https://youtu.be/abc?si=x&t=42")).toMatchObject({ ok: true, link: { url: "https://youtu.be/abc?t=42" } });
    expect(parse("https://youtu.be/abc?si=xyz")).toMatchObject({ ok: true, link: { platform: "youtube", urlKey: "youtu.be/abc" } });
    expect(parse("https://instagram.com/reel/XY/")).toMatchObject({ ok: true, link: { platform: "instagram" } });
    expect(parse("https://notyoutube.com/watch")).toMatchObject({ ok: true, link: { platform: "web" } });
    expect(parse("https://example.com/tiktok.com/x")).toMatchObject({ ok: true, link: { platform: "web" } });
  });

  it("de-duplicates the same link shared with tracking parameters", () => {
    const a = parse("https://www.instagram.com/p/abc/?igsh=1&utm_source=x");
    const b = parse("https://instagram.com/p/abc#comments");
    expect(a.ok && b.ok && a.link.urlKey === b.link.urlKey).toBe(true);
  });

  it("rejects unsafe protocols, credentials and private addresses", () => {
    for (const [input, error] of [
      ["javascript:alert(1)", "invalid"],
      ["data:text/html,hi", "invalid"],
      ["http://example.com", "not_https"],
      ["https://user:pass@example.com", "credentials"],
      ["https://localhost/x", "private_host"],
      ["https://192.168.1.10/", "private_host"],
      ["https://169.254.169.254/latest", "private_host"],
      ["https://intranet/", "private_host"],
      ["not a link", "invalid"],
    ] as const) {
      expect(parse(input), input).toEqual({ ok: false, error });
    }
  });

  it("gives the AI only chosen ideas: no links, no authors, trimmed", () => {
    const ideas = ideasForPlanning([{ title: "Hot springs", note: "x".repeat(600), place: "Calistoga", platform: "tiktok" }]);
    expect(ideas).toEqual([{ place: "Calistoga", title: "Hot springs", note: "x".repeat(240), sharedFrom: "TikTok" }]);
  });
});
