import type { PhotoKey } from "@/content/photos";

/**
 * SAMPLE CONTENT for the My World preview: one fictional traveler's passport.
 *
 * None of this is the signed-in user's travel history. Companions are
 * fictional first names; photos are Unsplash photographs of the places, not
 * pictures anyone in this sample took. Statistics and stamps are derived
 * from these trips (see passportStats / passportStamps), never typed in.
 */

/** ISO 3166-1 numeric codes, matching feature ids in world-atlas. */
export const COUNTRIES = {
  "840": "United States",
  "392": "Japan",
  "250": "France",
  "380": "Italy",
  "300": "Greece",
  "704": "Vietnam",
  "792": "Türkiye",
  "578": "Norway",
  "826": "United Kingdom",
} as const;

export type CountryId = keyof typeof COUNTRIES;

export type StampMotif = "mountain" | "city" | "coast" | "temple" | "tower" | "canal";

export type Place = {
  id: string;
  name: string;
  country: CountryId;
  /** [longitude, latitude] */
  coords: [number, number];
  motif: StampMotif;
};

export const PLACES: Place[] = [
  { id: "yosemite", name: "Yosemite", country: "840", coords: [-119.54, 37.75], motif: "mountain" },
  { id: "san-francisco", name: "San Francisco", country: "840", coords: [-122.42, 37.77], motif: "city" },
  { id: "big-sur", name: "Big Sur", country: "840", coords: [-121.81, 36.27], motif: "coast" },
  { id: "new-york", name: "New York", country: "840", coords: [-74.0, 40.71], motif: "city" },
  { id: "tokyo", name: "Tokyo", country: "392", coords: [139.69, 35.69], motif: "tower" },
  { id: "kyoto", name: "Kyoto", country: "392", coords: [135.77, 35.01], motif: "temple" },
  { id: "paris", name: "Paris", country: "250", coords: [2.35, 48.86], motif: "tower" },
  { id: "venice", name: "Venice", country: "380", coords: [12.33, 45.44], motif: "canal" },
  { id: "cinque-terre", name: "Cinque Terre", country: "380", coords: [9.71, 44.13], motif: "coast" },
  { id: "dolomites", name: "Dolomites", country: "380", coords: [12.08, 46.69], motif: "mountain" },
  // Wishlist
  { id: "santorini", name: "Santorini", country: "300", coords: [25.43, 36.39], motif: "coast" },
  { id: "ha-long-bay", name: "Ha Long Bay", country: "704", coords: [107.08, 20.91], motif: "coast" },
  { id: "cappadocia", name: "Cappadocia", country: "792", coords: [34.83, 38.64], motif: "mountain" },
  { id: "lofoten", name: "Lofoten", country: "578", coords: [13.9, 68.2], motif: "mountain" },
  { id: "isle-of-skye", name: "Isle of Skye", country: "826", coords: [-6.2, 57.5], motif: "mountain" },
];

export type AlbumPhoto = { photo: PhotoKey; caption: string; place: string };

export type SampleTrip = {
  id: string;
  title: string;
  places: string[];
  /** ISO dates. */
  start: string;
  end: string;
  companions: string[];
  note: string;
  cover: PhotoKey;
  photos: AlbumPhoto[];
};

export const SAMPLE_TRIPS: SampleTrip[] = [
  {
    id: "yosemite-weekend",
    title: "A weekend in Yosemite",
    places: ["yosemite"],
    start: "2025-10-17",
    end: "2025-10-19",
    companions: ["Priya", "Marcus", "Dani", "Theo"],
    note: "First trip planned in TripSync. Everyone's budget fit, and nobody had to say theirs out loud.",
    cover: "yosemiteValley",
    photos: [
      { photo: "yosemiteValley", caption: "Fog lifting off the valley on the first morning.", place: "yosemite" },
      { photo: "yosemiteElCapitan", caption: "Lunch stop in the meadow below El Capitan.", place: "yosemite" },
      { photo: "yosemiteFalls", caption: "The falls, reflected. Worth the early alarm.", place: "yosemite" },
    ],
  },
  {
    id: "tokyo-friends",
    title: "Tokyo with friends",
    places: ["tokyo", "kyoto"],
    start: "2025-03-22",
    end: "2025-03-30",
    companions: ["Sam", "Jin", "Aiko"],
    note: "Six days of eating our way through Tokyo, then two in Kyoto.",
    cover: "tokyoNeon",
    photos: [
      { photo: "tokyoNeon", caption: "Night one: completely lost, completely happy.", place: "tokyo" },
      { photo: "tokyoAlley", caption: "The tiny alley where we ate three nights in a row.", place: "tokyo" },
      { photo: "tokyoShibuya", caption: "Shibuya after the rain.", place: "tokyo" },
      { photo: "tokyoTower", caption: "Tokyo Tower from the observation deck at dusk.", place: "tokyo" },
      { photo: "tokyoShopfront", caption: "Breakfast spot with the best curtains.", place: "tokyo" },
      { photo: "kyotoStreet", caption: "Up the lane toward the pagoda in Kyoto.", place: "kyoto" },
      { photo: "kyotoPagoda", caption: "Kyoto from above, just before sunset.", place: "kyoto" },
    ],
  },
  {
    id: "summer-paris",
    title: "Summer in Paris",
    places: ["paris"],
    start: "2024-07-08",
    end: "2024-07-14",
    companions: ["Elena", "Dani"],
    note: "A week of long walks, river picnics and too many bakeries.",
    cover: "parisEiffelRiver",
    photos: [
      { photo: "parisEiffelRiver", caption: "Sunrise over the Seine.", place: "paris" },
      { photo: "parisBridge", caption: "The bridge with the lamps, on our last evening.", place: "paris" },
      { photo: "parisStreet", caption: "Turned a corner and there it was.", place: "paris" },
      { photo: "parisGardens", caption: "Picnic in the gardens.", place: "paris" },
    ],
  },
  {
    id: "california-coast",
    title: "California coastal road trip",
    places: ["san-francisco", "big-sur"],
    start: "2024-08-23",
    end: "2024-08-26",
    companions: ["Priya", "Marcus", "Elena"],
    note: "From the city down the coast with one playlist, voted on track by track.",
    cover: "coastCove",
    photos: [
      { photo: "goldenGateDusk", caption: "Leaving the city at dusk.", place: "san-francisco" },
      { photo: "goldenGateDay", caption: "One more look at the bridge on the way back.", place: "san-francisco" },
      { photo: "coastCove", caption: "The cove we nearly drove past.", place: "big-sur" },
      { photo: "coastSunset", caption: "Sunset picnic on the rocks.", place: "big-sur" },
    ],
  },
  {
    id: "new-york-december",
    title: "New York in December",
    places: ["new-york"],
    start: "2024-12-27",
    end: "2024-12-31",
    companions: ["Jin", "Theo"],
    note: "Cold, crowded and completely worth it.",
    cover: "nycSunset",
    photos: [
      { photo: "nycSunset", caption: "Midtown at golden hour.", place: "new-york" },
      { photo: "nycAerial", caption: "The view down to the bridges.", place: "new-york" },
      { photo: "nycTimesSquare", caption: "We said we wouldn't. We did.", place: "new-york" },
      { photo: "nycBridgeNight", caption: "Walking back across the river at night.", place: "new-york" },
    ],
  },
  {
    id: "italian-summer",
    title: "Italian summer",
    places: ["venice", "dolomites", "cinque-terre"],
    start: "2023-06-10",
    end: "2023-06-20",
    companions: ["Elena", "Dani"],
    note: "Canals, mountains, then the sea. Ten days, three trains a day.",
    cover: "cinqueTerre",
    photos: [
      { photo: "venice", caption: "First stop: the Grand Canal.", place: "venice" },
      { photo: "dolomitesLake", caption: "The lake that looked fake in person too.", place: "dolomites" },
      { photo: "dolomitesBoat", caption: "Rented a rowboat for an hour, stayed for three.", place: "dolomites" },
      { photo: "cinqueTerre", caption: "Last swim of the trip.", place: "cinque-terre" },
    ],
  },
];

export type WishlistItem = {
  place: string;
  photo: PhotoKey;
  /** Saved inspiration shown when the destination is selected. */
  saved: string;
  /** A Community Hub sample trip with the same destination, if any. */
  communityTripId: string | null;
};

export const SAMPLE_WISHLIST: WishlistItem[] = [
  { place: "santorini", photo: "santorini", saved: "Shoulder-season ferries and a shared villa away from the crowds.", communityTripId: "santorini" },
  { place: "ha-long-bay", photo: "halongBay", saved: "An overnight boat between the limestone islands.", communityTripId: null },
  { place: "cappadocia", photo: "cappadocia", saved: "Sunrise balloon flights, booked well ahead.", communityTripId: null },
  { place: "lofoten", photo: "lofoten", saved: "Fishing villages and midnight sun hikes.", communityTripId: null },
  { place: "isle-of-skye", photo: "skye", saved: "A week of ridge walks and a car with good heating.", communityTripId: null },
];

/* ------------------------------------------------------------------ */
/* Derived views. Everything the UI shows is computed from the above. */
/* ------------------------------------------------------------------ */

const placeById = new Map(PLACES.map((p) => [p.id, p]));

export function getPlace(id: string): Place {
  const place = placeById.get(id);
  if (!place) throw new Error(`Unknown sample place: ${id}`);
  return place;
}

export function tripCountries(trip: SampleTrip): CountryId[] {
  return [...new Set(trip.places.map((id) => getPlace(id).country))];
}

export function passportStats(trips: SampleTrip[]) {
  return {
    countries: new Set(trips.flatMap(tripCountries)).size,
    places: new Set(trips.flatMap((t) => t.places)).size,
    trips: trips.length,
    companions: new Set(trips.flatMap((t) => t.companions)).size,
  };
}

export type Stamp = { id: string; place: Place; tripId: string; date: string };

/** One stamp per place visited, dated by the trip, newest first. */
export function passportStamps(trips: SampleTrip[]): Stamp[] {
  return trips
    .flatMap((t) => t.places.map((p) => ({ id: `${t.id}:${p}`, place: getPlace(p), tripId: t.id, date: t.start })))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function visitedCountries(trips: SampleTrip[]): Set<CountryId> {
  return new Set(trips.flatMap(tripCountries));
}

export function wishlistCountries(items: WishlistItem[], trips: SampleTrip[]): Set<CountryId> {
  const visited = visitedCountries(trips);
  return new Set(items.map((w) => getPlace(w.place).country).filter((c) => !visited.has(c)));
}

/** What the map, list, stamps and albums show for a selection. */
export type Selection = { kind: "country"; id: CountryId } | { kind: "place"; id: string } | null;

export function resolveSelection(selection: Selection, trips: SampleTrip[], wishlist: WishlistItem[]) {
  if (!selection) return null;
  const country = selection.kind === "country" ? selection.id : getPlace(selection.id).country;
  const matchesPlace = (placeId: string) => (selection.kind === "place" ? placeId === selection.id : getPlace(placeId).country === country);
  return {
    country,
    countryName: COUNTRIES[country],
    title: selection.kind === "place" ? getPlace(selection.id).name : COUNTRIES[country],
    trips: trips.filter((t) => t.places.some(matchesPlace)),
    wishlist: wishlist.filter((w) => matchesPlace(w.place)),
  };
}

export function formatTripDates(start: string, end: string): string {
  const s = new Date(`${start}T12:00:00Z`);
  const e = new Date(`${end}T12:00:00Z`);
  const month = (d: Date) => d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  const sameMonth = s.getUTCMonth() === e.getUTCMonth() && s.getUTCFullYear() === e.getUTCFullYear();
  return sameMonth
    ? `${month(s)} ${s.getUTCDate()}–${e.getUTCDate()}, ${e.getUTCFullYear()}`
    : `${month(s)} ${s.getUTCDate()} – ${month(e)} ${e.getUTCDate()}, ${e.getUTCFullYear()}`;
}
