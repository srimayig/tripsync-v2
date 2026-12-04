import type { PhotoKey } from "@/content/photos";

/**
 * SAMPLE CONTENT for the Community Hub preview.
 *
 * Every trip, contributor, tip and budget range here is fictional and
 * illustrative. Nothing is real community activity, and photos are Unsplash
 * photographs, not pictures taken by these (fictional) contributors. The UI
 * must label this content as sample wherever it appears.
 */

export const COMMUNITY_CATEGORIES = [
  { id: "weekend", label: "Weekend escapes" },
  { id: "student", label: "Student-friendly" },
  { id: "nature", label: "Nature & adventure" },
  { id: "food", label: "Food & culture" },
  { id: "beach", label: "Beach & relaxation" },
  { id: "city", label: "City breaks" },
] as const;

export type CommunityCategory = (typeof COMMUNITY_CATEGORIES)[number]["id"];

export type SampleContributor = { name: string; initials: string; campus: "Berkeley" | null };

export type CommunityTrip = {
  id: string;
  title: string;
  destination: string;
  /** Where "Make it yours" points the real trip-creation form. */
  plannerDestination: string;
  region: string;
  nights: number;
  style: string;
  categories: CommunityCategory[];
  /** Illustrative group size. */
  groupSize: number;
  /** Illustrative per-person range in whole dollars, never a quote. */
  sampleBudgetUsd: { low: number; high: number };
  summary: string;
  contributor: SampleContributor;
  cover: PhotoKey;
  photos: PhotoKey[];
  highlights: { day: string; title: string; detail: string }[];
  tips: string[];
};

const PRIYA: SampleContributor = { name: "Priya S.", initials: "PS", campus: "Berkeley" };
const MARCUS: SampleContributor = { name: "Marcus L.", initials: "ML", campus: "Berkeley" };
const ELENA: SampleContributor = { name: "Elena R.", initials: "ER", campus: "Berkeley" };
const JIN: SampleContributor = { name: "Jin W.", initials: "JW", campus: null };
const SAM: SampleContributor = { name: "Sam O.", initials: "SO", campus: null };

export const COMMUNITY_TRIPS: CommunityTrip[] = [
  {
    id: "yosemite-weekend",
    title: "Granite and campfires in Yosemite",
    destination: "Yosemite National Park",
    plannerDestination: "Yosemite National Park, CA",
    region: "California",
    nights: 2,
    style: "Hiking and camping",
    categories: ["weekend", "student", "nature"],
    groupSize: 6,
    sampleBudgetUsd: { low: 140, high: 240 },
    summary: "Two nights in the valley: a big hike, a lazy river afternoon and a campfire dinner everyone chipped in for.",
    contributor: PRIYA,
    cover: "yosemiteValley",
    photos: ["yosemiteValley", "yosemiteElCapitan", "yosemiteFalls"],
    highlights: [
      { day: "Day 1", title: "Drive in and settle", detail: "Leave after Friday class, carpool in two cars, dinner at camp." },
      { day: "Day 2", title: "The big hike", detail: "One long trail for the keen hikers, a shorter loop for everyone else, meet up at the river." },
      { day: "Day 3", title: "Valley views", detail: "Sunrise at a viewpoint, pack up and head home before traffic." },
    ],
    tips: [
      "Campsites and park entry can need reservations well ahead. Check the park's site before you commit.",
      "Split the group into a fast and a relaxed hiking crew so nobody is miserable.",
      "Shared groceries kept food costs low. Assign one person per meal.",
    ],
  },
  {
    id: "big-sur-coast",
    title: "Slow road down the Big Sur coast",
    destination: "Big Sur",
    plannerDestination: "Big Sur, CA",
    region: "California",
    nights: 2,
    style: "Scenic road trip",
    categories: ["weekend", "beach", "nature"],
    groupSize: 4,
    sampleBudgetUsd: { low: 160, high: 280 },
    summary: "A coastal drive with lots of pull-offs, one cozy rental, and a sunset picnic on the rocks.",
    contributor: ELENA,
    cover: "coastCove",
    photos: ["coastCove", "coastSunset"],
    highlights: [
      { day: "Day 1", title: "Head south", detail: "Stop for lunch on the way, check in by late afternoon." },
      { day: "Day 2", title: "Coves and viewpoints", detail: "Short walks to the water, a picnic, and a sunset nobody wanted to leave." },
      { day: "Day 3", title: "Back up the coast", detail: "Breakfast out, then the drive home with a playlist vote." },
    ],
    tips: [
      "Cell service is patchy. Download maps before you go.",
      "Road closures happen; have a backup route in the plan.",
    ],
  },
  {
    id: "desert-southwest",
    title: "Red rock road trip",
    destination: "Monument Valley and Page, Arizona",
    plannerDestination: "Page, AZ",
    region: "American Southwest",
    nights: 4,
    style: "Road trip",
    categories: ["student", "nature"],
    groupSize: 5,
    sampleBudgetUsd: { low: 320, high: 480 },
    summary: "Spring break in one rented van: canyon overlooks, desert sunsets and a lot of gas-station snacks.",
    contributor: MARCUS,
    cover: "monumentValley",
    photos: ["monumentValley", "horseshoeBend", "desertRoad", "camperVan"],
    highlights: [
      { day: "Day 1–2", title: "The long drive", detail: "Two driving days with swaps every two hours." },
      { day: "Day 3", title: "Canyon overlooks", detail: "Short hikes to the big viewpoints, early to beat the heat." },
      { day: "Day 4", title: "Monument Valley", detail: "A scenic loop and a sunset everyone photographed." },
    ],
    tips: [
      "Agree on driver rotations before you leave. TripSync's check-in asks who's willing to drive.",
      "Some viewpoints are on tribal land with their own fees and rules.",
    ],
  },
  {
    id: "sf-student",
    title: "San Francisco on a student budget",
    destination: "San Francisco",
    plannerDestination: "San Francisco, CA",
    region: "California",
    nights: 1,
    style: "City wandering",
    categories: ["weekend", "student", "city", "food"],
    groupSize: 4,
    sampleBudgetUsd: { low: 60, high: 140 },
    summary: "Transit, bridge views, cheap eats and one splurge dinner. A great first group trip.",
    contributor: PRIYA,
    cover: "goldenGateDusk",
    photos: ["goldenGateDusk", "goldenGateDay"],
    highlights: [
      { day: "Day 1", title: "Neighborhoods on foot", detail: "Ride transit in, walk between neighborhoods, picnic lunch." },
      { day: "Day 2", title: "Bridge morning", detail: "Walk or bike toward the bridge, brunch, transit home." },
    ],
    tips: ["A shared hostel room can beat a hotel for four people.", "Bring layers. It's colder than you think."],
  },
  {
    id: "nyc-break",
    title: "Four days in New York",
    destination: "New York City",
    plannerDestination: "New York, NY",
    region: "New York",
    nights: 4,
    style: "Big-city break",
    categories: ["city", "food"],
    groupSize: 4,
    sampleBudgetUsd: { low: 700, high: 1100 },
    summary: "Skyline views, too many bagels, and one Broadway rush-ticket gamble that paid off.",
    contributor: JIN,
    cover: "nycSunset",
    photos: ["nycSunset", "nycAerial", "nycTimesSquare", "nycBridgeNight"],
    highlights: [
      { day: "Day 1", title: "Midtown evening", detail: "Land, drop bags, and walk until the lights come on." },
      { day: "Day 2", title: "Bridges and boroughs", detail: "Walk a bridge, explore the other side, food hall dinner." },
      { day: "Day 3", title: "Museums and a show", detail: "A museum morning, then try for same-day tickets." },
    ],
    tips: ["A weekly transit pass can pay off fast.", "Split a larger rental only if everyone's budget fits it."],
  },
  {
    id: "tokyo-food",
    title: "Tokyo after dark: food and culture",
    destination: "Tokyo, Japan",
    plannerDestination: "Tokyo, Japan",
    region: "Japan",
    nights: 7,
    style: "Food and culture",
    categories: ["food", "city"],
    groupSize: 3,
    sampleBudgetUsd: { low: 1600, high: 2400 },
    summary: "Alley-side dinners, late-night neon walks and a day trip out of the city.",
    contributor: SAM,
    cover: "tokyoAlley",
    photos: ["tokyoAlley", "tokyoNeon", "tokyoShibuya", "tokyoShopfront", "tokyoTower"],
    highlights: [
      { day: "Days 1–2", title: "Find your feet", detail: "Transit cards, convenience-store breakfasts, an evening food crawl." },
      { day: "Days 3–5", title: "Neighborhood days", detail: "One neighborhood per day, with a shared list of places to eat." },
      { day: "Day 6", title: "Day trip", detail: "Out of the city by train for temples or mountains." },
    ],
    tips: ["Carry some cash; not every small spot takes cards.", "Pick a nightly meeting point in case the group splits up."],
  },
  {
    id: "cinque-terre",
    title: "Cinque Terre: hike, swim, repeat",
    destination: "Cinque Terre, Italy",
    plannerDestination: "Cinque Terre, Italy",
    region: "Italy",
    nights: 4,
    style: "Coastal hiking",
    categories: ["beach", "nature", "food"],
    groupSize: 4,
    sampleBudgetUsd: { low: 900, high: 1400 },
    summary: "Village-to-village trails in the morning, swims in the afternoon, pasta every night.",
    contributor: ELENA,
    cover: "cinqueTerre",
    photos: ["cinqueTerre"],
    highlights: [
      { day: "Day 1", title: "Arrive by train", detail: "Check in, sunset aperitivo by the harbor." },
      { day: "Days 2–3", title: "Trail days", detail: "Hike between villages, swim, and train back when legs give out." },
    ],
    tips: ["Some trails need a pass and can close after rain.", "Stay one village over from the busiest one for quieter evenings."],
  },
  {
    id: "santorini",
    title: "Santorini on a shoestring",
    destination: "Santorini, Greece",
    plannerDestination: "Santorini, Greece",
    region: "Greece",
    nights: 5,
    style: "Island slow travel",
    categories: ["beach", "food"],
    groupSize: 5,
    sampleBudgetUsd: { low: 1100, high: 1600 },
    summary: "Off-season ferries, a shared villa away from the caldera crowds and long beach days.",
    contributor: JIN,
    cover: "santorini",
    photos: ["santorini"],
    highlights: [
      { day: "Day 1", title: "Ferry in", detail: "Arrive by ferry, groceries for the villa, a quiet first night." },
      { day: "Days 2–4", title: "Beach days", detail: "A different beach each day by local bus, one sunset splurge." },
    ],
    tips: ["Shoulder season can be much cheaper.", "Local buses are slow but stretch a student budget."],
  },
];

export function getCommunityTrip(id: string): CommunityTrip | null {
  return COMMUNITY_TRIPS.find((t) => t.id === id) ?? null;
}

export type CommunityFilter = { category: CommunityCategory | "all"; query: string };

/** Category plus free-text search over title, destination, region, style and summary. */
export function filterCommunityTrips(trips: CommunityTrip[], filter: CommunityFilter): CommunityTrip[] {
  const terms = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  return trips.filter((t) => {
    if (filter.category !== "all" && !t.categories.includes(filter.category)) return false;
    if (terms.length === 0) return true;
    const haystack = [t.title, t.destination, t.region, t.style, t.summary].join(" ").toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

/** Sample trips from the Berkeley campus community preview. */
export const BERKELEY_TRIPS = COMMUNITY_TRIPS.filter((t) => t.contributor.campus === "Berkeley");

export function formatSampleBudget(b: CommunityTrip["sampleBudgetUsd"]): string {
  const f = (n: number) => `$${n.toLocaleString("en-US")}`;
  return `${f(b.low)}–${f(b.high)}`;
}
