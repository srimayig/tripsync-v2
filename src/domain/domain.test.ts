import { describe, expect, it } from "vitest";
import {
  EMPTY_FORM,
  createSubmissionSchema,
  nonNegotiableCandidates,
  normalizeNonNegotiables,
  parseDraft,
  parseSharedAnswers,
  parseSubmittedAnswers,
  splitSubmission,
  type CheckInForm,
  type SubmittedAnswers,
} from "@/domain/checkin/schema";
import { firstInvalidStep, validateStep } from "@/domain/checkin/steps";
import { bestDateWindow, reconcileGroup, type GroupSyncInput } from "@/domain/group-sync/reconcile";
import { deriveStage, nextActions } from "@/domain/trip/stage";
import { safeNextPath } from "@/lib/safe-next";

const OPEN = { destinationMode: "open" } as const;

function completeForm(overrides: Partial<CheckInForm> = {}): CheckInForm {
  return {
    ...EMPTY_FORM,
    departureCity: "Berkeley, CA",
    dateFlexibility: "flexible",
    startDate: "2027-01-08",
    endDate: "2027-01-20",
    nights: 2,
    budgetDollars: 300,
    budgetIsHard: true,
    atmospheres: ["chill", "nature"],
    activities: ["hiking"],
    pace: "balanced",
    transportModes: ["drive"],
    driverRole: "passenger",
    maxTravelHours: 4,
    stayTypes: ["rental"],
    rooming: "shared_room_ok",
    ...overrides,
  };
}

function answers(overrides: Partial<CheckInForm> = {}): SubmittedAnswers {
  return splitSubmission(completeForm(overrides)).answers;
}

describe("check-in schema", () => {
  it("accepts a complete check-in", () => {
    expect(createSubmissionSchema(OPEN).safeParse(completeForm()).success).toBe(true);
  });

  it("requires dates unless the traveler is unsure", () => {
    const missing = completeForm({ startDate: "", endDate: "" });
    expect(validateStep("dates", missing, OPEN)).toMatchObject({ startDate: expect.any(String) });
    const unsure = completeForm({ dateFlexibility: "unsure", startDate: "", endDate: "" });
    expect(validateStep("dates", unsure, OPEN)).toEqual({});
  });

  it("rejects reversed or too-short date windows", () => {
    expect(validateStep("dates", completeForm({ startDate: "2027-01-10", endDate: "2027-01-09" }), OPEN)).toHaveProperty(
      "endDate",
    );
    expect(
      validateStep("dates", completeForm({ startDate: "2027-01-10", endDate: "2027-01-11", nights: 3 }), OPEN),
    ).toHaveProperty("endDate");
  });

  it("asks drivers about their car only when driving is chosen", () => {
    expect(validateStep("transport", completeForm({ driverRole: null }), OPEN)).toHaveProperty("driverRole");
    expect(validateStep("transport", completeForm({ transportModes: ["fly"], driverRole: null }), OPEN)).toEqual({});
  });

  it("requires a destination flexibility answer only for known destinations", () => {
    expect(validateStep("destination", completeForm(), OPEN)).toEqual({});
    expect(validateStep("destination", completeForm(), { destinationMode: "known" })).toHaveProperty(
      "openToAlternatives",
    );
  });

  it("rejects out-of-range budgets and unknown option ids", () => {
    const schema = createSubmissionSchema(OPEN);
    expect(schema.safeParse(completeForm({ budgetDollars: 5 })).success).toBe(false);
    expect(schema.safeParse({ ...completeForm(), atmospheres: ["rave"] }).success).toBe(false);
    expect(schema.safeParse({ ...completeForm(), atmospheres: ["chill", "nature", "culture", "foodie"] }).success).toBe(
      false,
    );
  });

  it("points review back to the first incomplete step", () => {
    expect(firstInvalidStep(EMPTY_FORM, OPEN)).toBe("from");
    expect(firstInvalidStep(completeForm({ pace: null }), OPEN)).toBe("pace");
    expect(firstInvalidStep(completeForm(), OPEN)).toBeNull();
  });

  it("parses stale or tampered drafts leniently, field by field", () => {
    const draft = parseDraft({ departureCity: "Oakland", pace: "warp-speed", atmospheres: "chill", extra: 1 });
    expect(draft.departureCity).toBe("Oakland");
    expect(draft.pace).toBeNull();
    expect(draft.atmospheres).toEqual([]);
    expect(draft).not.toHaveProperty("extra");
    expect(parseDraft(null)).toEqual(EMPTY_FORM);
  });

  it("keeps the budget out of the shareable answers", () => {
    const { answers: a, budget } = splitSubmission(completeForm({ budgetDollars: 317 }));
    expect(budget).toEqual({ maxPerPersonCents: 31_700, isHard: true });
    expect(Object.keys(a).filter((k) => /budget/i.test(k))).toEqual([]);
    expect(JSON.stringify(a)).not.toContain("317");
  });

  it("derives nights from exact dates and clears dates when unsure", () => {
    expect(answers({ dateFlexibility: "fixed", startDate: "2027-01-08", endDate: "2027-01-11" }).nights).toBe(3);
    const unsure = answers({ dateFlexibility: "unsure" });
    expect([unsure.startDate, unsure.endDate]).toEqual(["", ""]);
  });

  it("round-trips stored answers through the strict parser", () => {
    expect(parseSubmittedAnswers(answers(), OPEN)).not.toBeNull();
    expect(parseSubmittedAnswers({ departureCity: "x" }, OPEN)).toBeNull();
  });
});

describe("non-negotiables", () => {
  it("offers only constraints that follow from the traveler's answers", () => {
    const ids = nonNegotiableCandidates(completeForm()).map((c) => c.id);
    expect(ids).toEqual(["budget", "dates", "travel_time", "transport_modes", "stay_types"]);
  });

  it("locks hard budgets and any dietary or accessibility needs", () => {
    const form = completeForm({ dietary: ["vegan"], accessibility: ["step_free"], nonNegotiables: [] });
    expect(normalizeNonNegotiables(form)).toEqual(["budget", "dietary", "accessibility"]);
  });

  it("drops selections that no longer apply", () => {
    const form = completeForm({ rooming: "shared_room_ok", nonNegotiables: ["own_room", "dates"] });
    expect(normalizeNonNegotiables(form)).toEqual(["budget", "dates"]);
  });
});

describe("bestDateWindow", () => {
  it("finds a window everyone can make", () => {
    const w = bestDateWindow(
      [
        { start: "2027-01-08", end: "2027-01-20" },
        { start: "2027-01-10", end: "2027-01-15" },
      ],
      2,
    );
    expect(w).toEqual({ start: "2027-01-10", end: "2027-01-12", nights: 2, available: 2, outOf: 2 });
  });

  it("maximizes coverage when no window fits everyone", () => {
    const w = bestDateWindow(
      [
        { start: "2027-01-01", end: "2027-01-05" },
        { start: "2027-01-02", end: "2027-01-06" },
        { start: "2027-02-01", end: "2027-02-04" },
      ],
      3,
    );
    expect(w).toMatchObject({ start: "2027-01-02", available: 2, outOf: 3 });
  });

  it("returns null when no one's range is long enough", () => {
    expect(bestDateWindow([{ start: "2027-01-01", end: "2027-01-02" }], 3)).toBeNull();
  });
});

describe("reconcileGroup", () => {
  const base: GroupSyncInput = {
    trip: { destinationMode: "open", destination: null, expectedGroupSize: 3 },
    memberCount: 3,
    checkins: [],
    needs: { dietary: {}, accessibility: {}, notesCount: 0 },
    departures: [],
    budget: { submittedCount: 0, hardCount: 0, band: null },
  };

  it("treats an incomplete group as missing information, not conflict", () => {
    const sync = reconcileGroup({ ...base, checkins: [answers()] });
    expect(sync.readiness).toEqual({ joined: 3, expected: 3, submitted: 1, pending: 2 });
    expect(sync.findings.every((f) => f.kind === "missing")).toBe(true);
  });

  it("reports shared interests picked by at least half the group", () => {
    const sync = reconcileGroup({
      ...base,
      checkins: [
        answers({ atmospheres: ["chill", "nature"] }),
        answers({ atmospheres: ["nature", "foodie"] }),
        answers({ atmospheres: ["nightlife"] }),
      ],
    });
    expect(sync.shared.atmospheres.map((t) => [t.id, t.count])).toEqual([["nature", 2]]);
  });

  it("flags non-overlapping dates as a conflict only when dates are non-negotiable", () => {
    const a = { dateFlexibility: "fixed" as const, startDate: "2027-01-08", endDate: "2027-01-10" };
    const b = { dateFlexibility: "fixed" as const, startDate: "2027-02-08", endDate: "2027-02-10" };
    const soft = reconcileGroup({ ...base, memberCount: 2, checkins: [answers(a), answers(b)] });
    expect(soft.findings.find((f) => f.topic === "dates")?.kind).toBe("tension");
    const hard = reconcileGroup({
      ...base,
      memberCount: 2,
      checkins: [answers({ ...a, nonNegotiables: ["dates"] }), answers(b)],
    });
    expect(hard.findings.find((f) => f.topic === "dates")?.kind).toBe("conflict");
    expect(hard.findings[0].kind).toBe("conflict");
  });

  it("does not call undecided dates a conflict", () => {
    const sync = reconcileGroup({
      ...base,
      memberCount: 2,
      checkins: [answers(), answers({ dateFlexibility: "unsure", startDate: "", endDate: "" })],
    });
    const dateFindings = sync.findings.filter((f) => f.topic === "dates");
    expect(dateFindings.map((f) => f.kind)).toEqual(["missing"]);
  });

  it("detects transport and stay with no overlap", () => {
    const sync = reconcileGroup({
      ...base,
      memberCount: 2,
      checkins: [
        answers({ transportModes: ["fly"], driverRole: null, stayTypes: ["hotel"] }),
        answers({ transportModes: ["drive"], stayTypes: ["camping"], nonNegotiables: ["stay_types"] }),
      ],
    });
    expect(sync.findings.find((f) => f.topic === "transport")?.kind).toBe("tension");
    expect(sync.findings.find((f) => f.topic === "stay")?.kind).toBe("conflict");
  });

  it("reports needs only from unlinked tallies, ignoring unknown ids", () => {
    const sync = reconcileGroup({
      ...base,
      checkins: [answers(), answers()],
      needs: { dietary: { vegan: 2, nut_allergy: 1, made_up: 5 }, accessibility: {}, notesCount: 1 },
    });
    expect(sync.needs.dietary.map((t) => [t.id, t.count])).toEqual([
      ["vegan", 2],
      ["nut_allergy", 1],
    ]);
    expect(sync.needs.additionalNotes).toBe(1);
  });

  it("parses anonymized records and keeps sensitive fields out", () => {
    const stored = answers({ dietary: ["vegan"], nonNegotiables: ["dietary"] }) as Record<string, unknown>;
    for (const k of ["departureCity", "dietary", "dietaryNotes", "accessibility", "accessibilityNotes", "notes"]) {
      delete stored[k];
    }
    const shared = parseSharedAnswers(stored, OPEN);
    expect(shared).not.toBeNull();
    expect(shared).not.toHaveProperty("departureCity");
    expect(shared).not.toHaveProperty("dietary");
  });

  it("explains a hidden budget band instead of showing a value", () => {
    const sync = reconcileGroup({ ...base, budget: { submittedCount: 2, hardCount: 1, band: null } });
    expect(sync.findings.some((f) => f.topic === "budget" && f.kind === "missing")).toBe(true);
  });
});

describe("trip stage", () => {
  it("progresses from inviting to ready", () => {
    const s = { status: "gathering" as const, expectedGroupSize: 3 };
    expect(deriveStage({ ...s, memberCount: 1, submittedCount: 0 })).toBe("inviting");
    expect(deriveStage({ ...s, memberCount: 3, submittedCount: 2 })).toBe("checking_in");
    expect(deriveStage({ ...s, memberCount: 3, submittedCount: 3 })).toBe("ready_to_plan");
  });

  it("puts the traveler's own check-in first", () => {
    const actions = nextActions({
      tripId: "t",
      stage: "inviting",
      isOrganizer: true,
      myCheckin: "draft",
      memberCount: 1,
      pendingCount: 1,
      expectedGroupSize: 4,
      conflictCount: 0,
    });
    expect(actions.map((a) => a.id)).toEqual(["finish_checkin", "invite"]);
    expect(actions[0].primary).toBe(true);
  });
});

describe("safeNextPath", () => {
  it.each([
    ["/trips/abc", "/trips/abc"],
    ["/invite/xyz?x=1", "/invite/xyz?x=1"],
    ["//evil.com", "/trips"],
    ["/\\evil.com", "/trips"],
    ["https://evil.com", "/trips"],
    ["javascript:alert(1)", "/trips"],
    ["", "/trips"],
    [undefined, "/trips"],
  ])("%s → %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});
