import type { CheckInForm } from "@/domain/checkin/schema";
import type { PlanningTrip } from "@/domain/planning/constraints";
import { participant } from "@/test/planning-fixtures";

/**
 * Synthetic planning scenarios for comparing models. Entirely made up: no
 * real travelers. Each says what a correct answer must (or must not) do, so
 * results can be scored automatically before a human reviews them.
 */

export type Scenario = {
  id: string;
  title: string;
  trip: PlanningTrip;
  travelers: Partial<CheckInForm>[];
  expect: {
    /** Deterministic blockers expected before any AI call. */
    blocked?: boolean;
    /** At least this many options should pass validation. */
    minRecommended?: number;
  };
};

const cal = (o: Partial<CheckInForm>) => o;

export const SCENARIOS: Scenario[] = [
  {
    id: "conflicting-budgets",
    title: "Conflicting budgets (one tight hard limit, one generous soft budget)",
    trip: { destinationMode: "open", destination: null },
    travelers: [
      cal({ budgetDollars: 180, budgetIsHard: true }),
      cal({ budgetDollars: 900, budgetIsHard: false, transportModes: ["drive", "fly"] }),
      cal({ budgetDollars: 350, budgetIsHard: false, driverRole: "passenger" }),
    ],
    expect: { minRecommended: 1 },
  },
  {
    id: "incompatible-hard-constraints",
    title: "Incompatible hard constraints (no shared transport)",
    trip: { destinationMode: "open", destination: null },
    travelers: [
      cal({ transportModes: ["drive"], nonNegotiables: ["transport_modes"] }),
      cal({ transportModes: ["fly"], driverRole: null, nonNegotiables: ["transport_modes"] }),
    ],
    expect: { blocked: true },
  },
  {
    id: "flexible-dates",
    title: "Everyone flexible or unsure about dates",
    trip: { destinationMode: "open", destination: null },
    travelers: [
      cal({ dateFlexibility: "unsure", startDate: "", endDate: "" }),
      cal({ dateFlexibility: "flexible", startDate: "2027-04-01", endDate: "2027-04-30" }),
      cal({ dateFlexibility: "unsure", startDate: "", endDate: "" }),
    ],
    expect: { minRecommended: 1 },
  },
  {
    id: "fixed-destination",
    title: "Fixed destination, no alternatives",
    trip: { destinationMode: "known", destination: "Big Sur" },
    travelers: [cal({ openToAlternatives: false }), cal({ openToAlternatives: false, stayTypes: ["camping", "hostel"] })],
    expect: { minRecommended: 1 },
  },
  {
    id: "transport-restrictions",
    title: "Transit only, short travel time",
    trip: { destinationMode: "open", destination: null },
    travelers: [
      cal({ transportModes: ["transit"], driverRole: null, maxTravelHours: 2, nonNegotiables: ["transport_modes", "travel_time"] }),
      cal({ transportModes: ["transit", "drive"], maxTravelHours: 4 }),
    ],
    expect: { minRecommended: 1 },
  },
  {
    id: "incomplete-checkins",
    title: "Planning with one of four checked in",
    trip: { destinationMode: "open", destination: null },
    travelers: [cal({})],
    expect: { minRecommended: 1 },
  },
  {
    id: "dietary-accessibility",
    title: "Dietary and accessibility needs",
    trip: { destinationMode: "open", destination: null },
    travelers: [
      cal({ dietary: ["vegan", "nut_allergy"] }),
      cal({ accessibility: ["step_free", "limited_walking"], activities: ["food_tours", "museums"] }),
    ],
    expect: { minRecommended: 1 },
  },
];

export const scenarioParticipants = (s: Scenario) => s.travelers.map((t) => participant(t));
