import { describe, expect, it } from "vitest";
import { itinerarySynthesisPrompt } from "@/ai/prompts";
import { buildItineraryPayload } from "@/server/planning/payload";
import { SOURCES } from "@/test/mock-provider";
import { OPEN_TRIP, itinerary, option, participant } from "@/test/planning-fixtures";
import { evaluateChange, assessPlan } from "@/domain/proposals/reconcile";
import { changeSchema, type PlanState } from "@/domain/proposals/change";
import { aiItinerary } from "./ai-schemas";
import { buildGroupConstraints, toAiBrief } from "./constraints";
import { carryLogistics, logisticsOf, splitStartTime, storedLogistics, withStartTime } from "./logistics";
import { privacyContext } from "./privacy";
import { SOFT_BUDGET_STRETCH } from "./costs";
import { pendingSuggestions, suggestTasks } from "./task-suggestions";
import { toCostLines, evidenceContext, validateItinerary } from "./validate";

const gc = buildGroupConstraints(OPEN_TRIP, [participant(), participant()]);
const ctx = { nights: 2, start: "2027-03-06", sources: SOURCES };

const withBookAhead = () => {
  const base = itinerary();
  return itinerary({
    days: base.days.map((d) =>
      d.day === 2
        ? { ...d, items: d.items.map((i) => (i.title === "Emerald Bay" ? { ...i, bookAhead: true, startTime: "13:30", details: "Kayak tour from the beach" } : i)) }
        : d,
    ),
  });
};

describe("itinerary output format", () => {
  it("accepts suggested start times and rejects malformed ones", () => {
    const itin = withBookAhead();
    expect(aiItinerary.safeParse(itin).success).toBe(true);
    const bad = { ...itin, days: itin.days.map((d) => ({ ...d, items: d.items.map((i) => ({ ...i, startTime: "25:00" })) })) };
    expect(aiItinerary.safeParse(bad).success).toBe(false);
  });

  it("stores a start time as a fixed prefix that reads back and fits the database limit", () => {
    const details = "x".repeat(380);
    const stored = withStartTime(details, "09:05");
    expect(stored.length).toBeLessThanOrEqual(400);
    expect(splitStartTime(stored)).toEqual({ time: "9:05 AM", details });
    expect(splitStartTime(withStartTime("Lunch", "12:30")).time).toBe("12:30 PM");
    expect(splitStartTime(withStartTime("Late", "00:15")).time).toBe("12:15 AM");
    expect(withStartTime(stored, "10:00")).toBe(stored); // never doubled
    expect(splitStartTime("No time here")).toEqual({ time: null, details: "No time here" });
  });

  it("saves the stay and travel sections and start times with the itinerary", () => {
    const itin = withBookAhead();
    const outcome = { researchMode: "none" as const, itinerary: itin, validation: validateItinerary(itin, gc, ctx), sources: SOURCES, repaired: false };
    const payload = buildItineraryPayload(outcome, privacyContext([participant(), participant()], gc.budget, SOFT_BUDGET_STRETCH));
    expect(storedLogistics.parse(payload.overview.logistics).stay.recommended.name).toBe("3-bedroom cabin near the lake");
    expect(payload.overview.logistics.bookAhead).toEqual([{ day: 2, title: "Emerald Bay" }]);
    expect(payload.items.find((i) => i.title === "Emerald Bay")?.details).toBe("Around 1:30 PM · Kayak tour from the beach");
  });

  it("reads an itinerary saved before these sections existed", () => {
    const old = storedLogistics.nullable().catch(null).default(null);
    expect(old.parse(undefined)).toBeNull();
    expect(old.parse({ stay: "garbled" })).toBeNull();
  });
});

describe("stay and travel validation", () => {
  it("never counts alternatives toward the budget", () => {
    const base = itinerary();
    const pricier = itinerary({
      stay: { ...base.stay, alternatives: [{ ...base.stay.alternatives[0], totalUsd: 5000, nightlyUsd: 2500 }] },
      transport: { ...base.transport, alternatives: [{ mode: "fly", summary: "Fly to Reno", durationHours: 1, costPerPersonUsd: 900, tradeoff: "Expensive" }] },
    });
    const a = validateItinerary(base, gc, ctx);
    const b = validateItinerary(pricier, gc, ctx);
    expect(b.cost.perPersonCents).toBe(a.cost.perPersonCents);
    expect(b.costLines).toEqual(a.costLines);
  });

  it("drops a travel alternative that breaks a firm limit, and repairs a plan whose own travel does", () => {
    const driveOnly = buildGroupConstraints(OPEN_TRIP, [
      participant({ transportModes: ["drive"], nonNegotiables: ["transport_modes"] }),
      participant(),
    ]);
    expect(driveOnly.transport.allowedModes).toEqual(["drive"]);
    const base = itinerary();
    const withFly = itinerary({
      transport: { ...base.transport, alternatives: [{ mode: "fly", summary: "Fly", durationHours: 1, costPerPersonUsd: 200, tradeoff: "Faster" }, { mode: "drive", summary: "Rent a van", durationHours: 3.5, costPerPersonUsd: 80, tradeoff: "One car" }] },
    });
    const v = validateItinerary(withFly, driveOnly, ctx);
    expect(v.cleaned.transport.alternatives.map((a) => a.mode)).toEqual(["drive"]);
    expect(v.valid).toBe(true);

    const flies = itinerary({ transport: { ...base.transport, there: { ...base.transport.there, mode: "fly" } } });
    const f = validateItinerary(flies, driveOnly, ctx);
    expect(f.valid).toBe(false);
    expect(f.repairable.join(" ")).toMatch(/ruled out/);
  });

  it("flags a stay estimate that disagrees with the lodging line as a warning, not a failure", () => {
    const base = itinerary();
    const off = itinerary({ stay: { ...base.stay, recommended: { ...base.stay.recommended, totalUsd: 1500 } } });
    const v = validateItinerary(off, gc, ctx);
    const check = v.checks.find((c) => c.id === "logistics");
    expect(check?.status).toBe("tension");
    expect(v.valid).toBe(true);
    expect(validateItinerary(base, gc, ctx).checks.find((c) => c.id === "logistics")?.status).toBe("planned");
  });
});

describe("carrying stay and travel into an approved change", () => {
  const itin = withBookAhead();
  const prev = logisticsOf(itin);
  const plan: PlanState = {
    days: itin.days.map((d) => ({ day: d.day, date: d.date })),
    items: itin.days.flatMap((d) => d.items.map((i, n) => ({ day: d.day, date: d.date, position: n + 1, slot: i.slot, kind: i.kind, title: i.title, details: i.details, durationMinutes: i.durationMinutes, optional: i.optional }))),
    costs: toCostLines(itin.costs, evidenceContext(SOURCES)),
  };
  const apply = (ops: unknown[]): PlanState => {
    const r = evaluateChange({ base: plan, change: changeSchema.parse({ ops }), author: "traveler", constraints: gc, notCheckedIn: 0 });
    if (!r.ok) throw new Error(r.error);
    return r.plan;
  };

  const setCost = (category: string, amountCents: number) => {
    const l = plan.costs.find((c) => c.category === category)!;
    return { op: "set_cost", replaces: { category: l.category, label: l.label }, line: { category: l.category, label: l.label, allocation: l.allocation, amountCents } };
  };

  it("keeps the sections as they were when the change doesn't touch them", () => {
    const after = apply([setCost("food", 5000)]);
    expect(carryLogistics(prev, plan, after)?.review).toEqual({ stay: false, transport: false });
  });

  it("marks the stay for review when the lodging line or a stay item changes, and keeps the flag", () => {
    const after = apply([setCost("lodging", 90000)]);
    const carried = carryLogistics(prev, plan, after)!;
    expect(carried.review).toEqual({ stay: true, transport: false });
    // A later unrelated change doesn't clear it.
    expect(carryLogistics(carried, after, after)?.review.stay).toBe(true);
  });

  it("marks travel for review when a travel item changes, and drops book-ahead items that are gone", () => {
    const drive = plan.items.find((i) => i.kind === "travel")!;
    const bay = plan.items.find((i) => i.title === "Emerald Bay")!;
    const after = apply([
      { op: "replace_item", day: drive.day, position: drive.position, item: { slot: drive.slot, kind: "travel", title: "Amtrak and bus", details: "", durationMinutes: 300 } },
      { op: "remove_item", day: bay.day, position: bay.position },
    ]);
    const carried = carryLogistics(prev, plan, after)!;
    expect(carried.review.transport).toBe(true);
    expect(carried.bookAhead).toEqual([]);
  });

  it("returns nothing for itineraries without the sections", () => {
    expect(carryLogistics(null, plan, plan)).toBeNull();
  });

  it("a stay-and-travel warning never blocks approval", () => {
    const tension = { id: "logistics", label: "Stay and travel", status: "tension" as const, detail: "x" };
    expect(assessPlan({ plan, status: "valid", storedChecks: [tension], constraints: gc }).approvable).toBe(true);
  });
});

describe("suggested booking tasks", () => {
  const view = (over: Partial<Parameters<typeof suggestTasks>[0]> = {}): Parameters<typeof suggestTasks>[0] => {
    const itin = withBookAhead();
    return {
      version: 1,
      items: itin.days.flatMap((d) => d.items.map((i) => ({ day: d.day, kind: i.kind, title: i.title, details: withStartTime(i.details, i.startTime), optional: i.optional }))),
      logistics: logisticsOf(itin),
      needsAddressed: [{ need: "vegetarian", how: "Cook at the cabin; pick places with vegetarian mains." }],
      verificationNeeded: ["Confirm the cabin allows six guests"],
      ...over,
    };
  };

  it("derives stay, travel, reservation, needs and prep tasks", () => {
    const s = suggestTasks(view());
    const titles = s.map((x) => x.title);
    expect(titles).toContain("Reserve the stay: 3-bedroom cabin near the lake");
    expect(titles).toContain("Confirm drivers and cars");
    expect(titles).toContain("Sort out parking");
    expect(titles).toContain("Reserve: Emerald Bay (day 2)");
    expect(titles).toContain("Confirm Vegetarian arrangements");
    expect(titles).toContain("Pack layers and snow chains just in case");
    expect(titles).toContain("Confirm the cabin allows six guests");
    expect(s.find((x) => x.title.startsWith("Reserve the stay"))?.category).toBe("lodging");
    expect(s.find((x) => x.title.startsWith("Reserve: Emerald"))?.note).toMatch(/^Kayak tour from the beach/);
    for (const x of s) {
      expect(x.title.length).toBeLessThanOrEqual(120);
      expect(x.note.length).toBeLessThanOrEqual(500);
      expect(x.note).toMatch(/Nothing is booked/);
      expect(`${x.title} ${x.note}`).not.toMatch(/\bconfirmed\b|has been booked|is reserved|reserved for you/i);
    }
    expect(new Set(s.map((x) => x.key)).size).toBe(s.length);
  });

  it("doesn't suggest what's already a task, however it's capitalized", () => {
    const s = suggestTasks(view());
    const left = pendingSuggestions(s, ["confirm drivers and cars!", "Reserve the stay: 3-bedroom cabin near the lake"]);
    expect(left.map((x) => x.title)).not.toContain("Confirm drivers and cars");
    expect(left).toHaveLength(s.length - 2);
  });

  it("recalculates from the current plan: removed reservations disappear, review notes appear", () => {
    const v = view();
    const after = view({
      version: 2,
      items: v.items.filter((i) => i.title !== "Emerald Bay"),
      logistics: { ...v.logistics!, review: { stay: true, transport: false } },
    });
    const s = suggestTasks(after);
    expect(s.map((x) => x.title)).not.toContain("Reserve: Emerald Bay (day 2)");
    expect(s.find((x) => x.category === "lodging")?.note).toMatch(/plan changed/);
    expect(s[0].note).toMatch(/version 2/);
  });

  it("works for itineraries made before stay and travel sections existed", () => {
    const s = suggestTasks(view({ logistics: null }));
    expect(s.map((x) => x.title)).toContain("Reserve the stay: Cabin");
  });
});

describe("itinerary prompt", () => {
  const hard = [participant({ budgetDollars: 437, budgetIsHard: true }), participant({ budgetDollars: 512, budgetIsHard: true })];
  const prompt = itinerarySynthesisPrompt(toAiBrief(buildGroupConstraints(OPEN_TRIP, hard)), option(), null);

  it("asks for times, meals, logistics, alternatives kept out of costs, and nothing invented", () => {
    expect(prompt).toMatch(/startTime/);
    expect(prompt).toMatch(/breakfast, lunch and dinner/);
    expect(prompt).toMatch(/checking in/);
    expect(prompt).toMatch(/Alternatives are only for comparison: never add them to costs/);
    expect(prompt).toMatch(/Never give flight numbers, timetables, or exact fares/);
    expect(prompt).toMatch(/never a specific listing or hotel you can't verify/);
    expect(prompt).toMatch(/More detail must not mean a fuller day/);
    expect(prompt).toMatch(/NO EXTERNAL RESEARCH/);
  });

  it("never contains a private budget amount", () => {
    expect(prompt).not.toMatch(/\b512\b|\b51200\b/);
  });
});

describe("time display", () => {
  it("shows model times in 12-hour form without touching ones that already are", async () => {
    const { humanizeTimes } = await import("./logistics");
    expect(humanizeTimes("13:00 - 14:00")).toBe("1:00 PM - 2:00 PM");
    expect(humanizeTimes("16:00")).toBe("4:00 PM");
    expect(humanizeTimes("Depart between 9:30 and 10:00")).toBe("Depart between 9:30 AM and 10:00 AM");
    expect(humanizeTimes("Around 9:30 AM, then 12:00 pm")).toBe("Around 9:30 AM, then 12:00 pm");
    expect(humanizeTimes("Route 1, 3 miles")).toBe("Route 1, 3 miles");
  });
});
