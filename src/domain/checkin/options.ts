/**
 * The vocabulary of the traveler check-in. IDs are persisted, so never rename
 * an existing ID; add new ones instead. Labels are presentation only.
 */

export const LANDSCAPES = [
  { id: "beach", label: "Beach & coast" },
  { id: "mountains", label: "Mountains" },
  { id: "lake", label: "Lakes & rivers" },
  { id: "forest", label: "Forest & cabins" },
  { id: "city", label: "City break" },
  { id: "desert", label: "Desert" },
  { id: "snow", label: "Snow" },
] as const;

export const ATMOSPHERES = [
  { id: "chill", label: "Chill & cozy", hint: "Slow mornings, good company" },
  { id: "adventure", label: "Adventure", hint: "Get outside, get moving" },
  { id: "nightlife", label: "Nightlife", hint: "Late nights, live music" },
  { id: "culture", label: "Culture", hint: "Museums, history, local life" },
  { id: "nature", label: "Into nature", hint: "Trails, views, stars" },
  { id: "foodie", label: "Food-first", hint: "Plan the day around meals" },
  { id: "wellness", label: "Reset & recharge", hint: "Hot springs, spa, quiet" },
  { id: "social", label: "Party with friends", hint: "Games, group dinners, chaos" },
] as const;

export const ACTIVITIES = [
  { id: "hiking", label: "Hiking", atmospheres: ["adventure", "nature"] },
  { id: "beach_day", label: "Beach days", atmospheres: ["chill", "nature", "social"] },
  { id: "water_sports", label: "Kayak & paddle", atmospheres: ["adventure", "nature"] },
  { id: "snow_sports", label: "Ski & snowboard", atmospheres: ["adventure"] },
  { id: "biking", label: "Biking", atmospheres: ["adventure", "nature"] },
  { id: "stargazing", label: "Stargazing", atmospheres: ["nature", "chill"] },
  { id: "photography", label: "Photo spots", atmospheres: ["nature", "culture"] },
  { id: "museums", label: "Museums", atmospheres: ["culture"] },
  { id: "markets", label: "Markets & shops", atmospheres: ["culture", "foodie"] },
  { id: "food_tours", label: "Food crawls", atmospheres: ["foodie", "culture", "social"] },
  { id: "cafes", label: "Cafés", atmospheres: ["chill", "foodie"] },
  { id: "cooking", label: "Cook together", atmospheres: ["chill", "social", "foodie"] },
  { id: "live_music", label: "Live music", atmospheres: ["nightlife", "culture", "social"] },
  { id: "bars_clubs", label: "Bars & clubs", atmospheres: ["nightlife", "social"] },
  { id: "games", label: "Games night", atmospheres: ["social", "chill"] },
  { id: "hot_springs", label: "Hot springs & spa", atmospheres: ["wellness", "chill"] },
  { id: "yoga", label: "Yoga & stretch", atmospheres: ["wellness"] },
  { id: "theme_parks", label: "Theme parks", atmospheres: ["adventure", "social"] },
] as const;

export const PACES = [
  { id: "relaxed", label: "Slow & restful", hint: "One plan a day, lots of downtime" },
  { id: "balanced", label: "Balanced", hint: "A couple of plans, room to wander" },
  { id: "packed", label: "Packed", hint: "See and do as much as we can" },
] as const;

export const TRANSPORT_MODES = [
  { id: "drive", label: "Road trip", hint: "Carpool in someone’s car" },
  { id: "transit", label: "Train or bus", hint: "Let someone else drive" },
  { id: "fly", label: "Fly", hint: "Worth it for farther places" },
] as const;

export const DRIVER_ROLES = [
  { id: "car_and_driver", label: "I can drive and bring a car" },
  { id: "driver_no_car", label: "I can drive, but don’t have a car" },
  { id: "passenger", label: "Passenger only" },
] as const;

export const MAX_TRAVEL_HOURS = [
  { id: 2, label: "Up to 2 hrs" },
  { id: 4, label: "Up to 4 hrs" },
  { id: 6, label: "Up to 6 hrs" },
  { id: 0, label: "Any distance" },
] as const;

export const STAY_TYPES = [
  { id: "rental", label: "House or cabin", hint: "Space to hang out together" },
  { id: "hotel", label: "Hotel", hint: "Simple and predictable" },
  { id: "hostel", label: "Hostel", hint: "Cheapest beds, social vibe" },
  { id: "camping", label: "Camping", hint: "Tents, campfires, stars" },
] as const;

export const ROOMING = [
  { id: "shared_bed_ok", label: "Happy to share a bed" },
  { id: "shared_room_ok", label: "Share a room, own bed" },
  { id: "own_room", label: "I need my own room" },
] as const;

export const DIETARY = [
  { id: "vegetarian", label: "Vegetarian" },
  { id: "vegan", label: "Vegan" },
  { id: "gluten_free", label: "Gluten-free" },
  { id: "dairy_free", label: "Dairy-free" },
  { id: "halal", label: "Halal" },
  { id: "kosher", label: "Kosher" },
  { id: "nut_allergy", label: "Nut allergy" },
  { id: "shellfish_allergy", label: "Shellfish allergy" },
] as const;

export const ACCESSIBILITY = [
  { id: "step_free", label: "Step-free access" },
  { id: "limited_walking", label: "Limited walking" },
  { id: "quiet_space", label: "Quiet space to recharge" },
  { id: "near_restroom", label: "Easy restroom access" },
] as const;

export const DATE_FLEXIBILITY = [
  { id: "fixed", label: "Exact dates", hint: "I know when I can go" },
  { id: "flexible", label: "A window", hint: "Any few days within a range" },
  { id: "unsure", label: "Not sure yet", hint: "I’ll add dates later" },
] as const;

/** "This or that" tradeoffs. -1 favors `left`, 1 favors `right`, 0 is neutral. */
export const TRADEOFFS = [
  { id: "cost_vs_comfort", left: "Spend less", right: "Stay nicer" },
  { id: "near_vs_far", left: "Closer to home", right: "Better destination" },
  { id: "do_vs_rest", left: "Do more", right: "Rest more" },
] as const;

type Ids<T extends readonly { id: unknown }[]> = T[number]["id"];

export type LandscapeId = Ids<typeof LANDSCAPES>;
export type AtmosphereId = Ids<typeof ATMOSPHERES>;
export type ActivityId = Ids<typeof ACTIVITIES>;
export type PaceId = Ids<typeof PACES>;
export type TransportModeId = Ids<typeof TRANSPORT_MODES>;
export type DriverRoleId = Ids<typeof DRIVER_ROLES>;
export type StayTypeId = Ids<typeof STAY_TYPES>;
export type RoomingId = Ids<typeof ROOMING>;
export type DietaryId = Ids<typeof DIETARY>;
export type AccessibilityId = Ids<typeof ACCESSIBILITY>;
export type DateFlexibilityId = Ids<typeof DATE_FLEXIBILITY>;
export type TradeoffId = Ids<typeof TRADEOFFS>;

export function ids<T extends readonly { id: unknown }[]>(options: T) {
  return options.map((o) => o.id) as [Ids<T>, ...Ids<T>[]];
}

export function labelOf<T extends readonly { id: unknown; label: string }[]>(
  options: T,
  id: Ids<T>,
): string {
  return options.find((o) => o.id === id)?.label ?? String(id);
}

/** Budget presets in whole dollars, used by the budget step. */
export const BUDGET_PRESETS = [150, 250, 400, 600, 1000] as const;

export const BUDGET_BANDS = {
  under_150: "Under $150",
  "150_250": "$150–$250",
  "250_400": "$250–$400",
  "400_600": "$400–$600",
  "600_1000": "$600–$1,000",
  "1000_plus": "$1,000+",
} as const;

export type BudgetBand = keyof typeof BUDGET_BANDS;
