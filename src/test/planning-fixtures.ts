import { EMPTY_FORM, splitSubmission, type CheckInForm } from "@/domain/checkin/schema";
import type { AiItinerary, AiOption } from "@/domain/planning/ai-schemas";
import type { PlanningParticipant } from "@/domain/planning/constraints";

/** Test-only builders for planning inputs and AI outputs. */

export function form(overrides: Partial<CheckInForm> = {}): CheckInForm {
  return {
    ...EMPTY_FORM,
    departureCity: "Berkeley, CA",
    dateFlexibility: "flexible",
    startDate: "2027-03-05",
    endDate: "2027-03-12",
    nights: 2,
    budgetDollars: 400,
    budgetIsHard: false,
    atmospheres: ["chill", "nature"],
    activities: ["hiking"],
    pace: "balanced",
    transportModes: ["drive", "transit"],
    driverRole: "car_and_driver",
    maxTravelHours: 4,
    stayTypes: ["rental", "hotel"],
    rooming: "shared_room_ok",
    ...overrides,
  };
}

export function participant(overrides: Partial<CheckInForm> = {}): PlanningParticipant {
  const { answers, budget } = splitSubmission(form(overrides));
  return { answers, budget };
}

export const OPEN_TRIP = { destinationMode: "open", destination: null } as const;
export const TAHOE_TRIP = { destinationMode: "known", destination: "Lake Tahoe" } as const;

export function option(overrides: Partial<AiOption> = {}): AiOption {
  return {
    title: "Cabin weekend in the Sierra",
    destination: "South Lake Tahoe",
    region: "California",
    summary: "A shared cabin near the lake with easy hikes.",
    whyItFits: ["Within driving range", "Nature and downtime"],
    experiences: [
      { name: "Eagle Lake hike", detail: "Short climb with lake views", sourceRefs: [1] },
      { name: "Emerald Bay", detail: "Scenic overlook", sourceRefs: [2] },
    ],
    transport: { mode: "drive", detail: "Carpool via I-80", oneWayHoursMin: 3, oneWayHoursMax: 3.5, sourceRefs: [1] },
    stay: { type: "rental", detail: "3-bedroom cabin", sourceRefs: [2] },
    nights: 2,
    dates: { start: "2027-03-06", end: "2027-03-08", assumption: "" },
    costs: [
      { category: "transport", label: "Gas and tolls", allocation: "shared", amountUsd: 120, evidence: "estimated", sourceRefs: [], note: "" },
      { category: "lodging", label: "Cabin, 2 nights", allocation: "shared", amountUsd: 600, evidence: "source_supported", sourceRefs: [2], note: "" },
      { category: "food", label: "Groceries and one dinner out", allocation: "per_person", amountUsd: 60, evidence: "estimated", sourceRefs: [], note: "" },
    ],
    needsAddressed: [],
    tradeoffs: [],
    unresolved: [],
    notIdealIf: ["Someone wants nightlife"],
    sourceRefs: [1, 2],
    ...overrides,
  };
}

export function itinerary(overrides: Partial<AiItinerary> = {}): AiItinerary {
  const item = (kind: AiItinerary["days"][number]["items"][number]["kind"], slot: AiItinerary["days"][number]["items"][number]["slot"], title: string, durationMinutes = 120) => ({
    slot,
    kind,
    title,
    details: "",
    durationMinutes,
    optional: false,
    sourceRefs: [1],
  });
  return {
    title: "Tahoe cabin weekend",
    overview: "Easy hikes and lake time.",
    days: [
      { day: 1, date: "2027-03-06", theme: "Arrive", items: [item("travel", "travel", "Drive up", 210), item("meal", "evening", "Dinner in"), item("stay", "overnight", "Cabin", 0)] },
      { day: 2, date: "2027-03-07", theme: "Explore", items: [item("activity", "morning", "Eagle Lake hike"), item("meal", "afternoon", "Picnic", 60), item("activity", "afternoon", "Emerald Bay"), item("stay", "overnight", "Cabin", 0)] },
      { day: 3, date: "2027-03-08", theme: "Home", items: [item("activity", "morning", "Beach walk", 60), item("travel", "travel", "Drive home", 210)] },
    ],
    costs: option().costs,
    mealPlan: "Cook breakfasts at the cabin; one dinner out.",
    needsAddressed: [],
    verificationNeeded: [],
    ...overrides,
  };
}
