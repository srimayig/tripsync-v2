import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { LIBRARY } from "@/content/photos";
import { BERKELEY_TRIPS, COMMUNITY_TRIPS, filterCommunityTrips, getCommunityTrip } from "./community";
import {
  COUNTRIES,
  PLACES,
  SAMPLE_TRIPS,
  SAMPLE_WISHLIST,
  formatTripDates,
  passportStamps,
  passportStats,
  resolveSelection,
  visitedCountries,
  wishlistCountries,
} from "./passport";

const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe("Community Hub sample data", () => {
  it("only references photos that exist in the verified library", () => {
    for (const t of COMMUNITY_TRIPS) {
      expect(LIBRARY[t.cover], t.id).toBeDefined();
      for (const p of t.photos) expect(LIBRARY[p], `${t.id}:${p}`).toBeDefined();
    }
  });

  it("has unique ids, sane sample budgets and at least one category each", () => {
    expect(new Set(ids(COMMUNITY_TRIPS)).size).toBe(COMMUNITY_TRIPS.length);
    for (const t of COMMUNITY_TRIPS) {
      expect(t.sampleBudgetUsd.low).toBeLessThan(t.sampleBudgetUsd.high);
      expect(t.categories.length).toBeGreaterThan(0);
      expect(t.plannerDestination.length).toBeLessThanOrEqual(120); // fits the real trip form
    }
  });

  it("filters by category", () => {
    expect(ids(filterCommunityTrips(COMMUNITY_TRIPS, { category: "beach", query: "" }))).toEqual([
      "big-sur-coast",
      "cinque-terre",
      "santorini",
    ]);
    expect(filterCommunityTrips(COMMUNITY_TRIPS, { category: "all", query: "" })).toHaveLength(COMMUNITY_TRIPS.length);
  });

  it("searches across destination, region and style, combined with the category", () => {
    expect(ids(filterCommunityTrips(COMMUNITY_TRIPS, { category: "all", query: "tokyo" }))).toEqual(["tokyo-food"]);
    expect(ids(filterCommunityTrips(COMMUNITY_TRIPS, { category: "all", query: "  ROAD trip " }))).toEqual(["big-sur-coast", "desert-southwest"]);
    expect(filterCommunityTrips(COMMUNITY_TRIPS, { category: "city", query: "yosemite" })).toEqual([]);
  });

  it("looks up trips by id only", () => {
    expect(getCommunityTrip("yosemite-weekend")?.destination).toBe("Yosemite National Park");
    expect(getCommunityTrip("<script>")).toBeNull();
    expect(BERKELEY_TRIPS.every((t) => t.contributor.campus === "Berkeley")).toBe(true);
  });
});

describe("My World sample passport", () => {
  it("references only known places, photos and community trips", () => {
    const placeIds = new Set(ids(PLACES));
    for (const t of SAMPLE_TRIPS) {
      expect(LIBRARY[t.cover]).toBeDefined();
      for (const p of t.places) expect(placeIds.has(p), p).toBe(true);
      for (const ph of t.photos) {
        expect(LIBRARY[ph.photo]).toBeDefined();
        expect(t.places, `${t.id} photo place`).toContain(ph.place);
      }
    }
    for (const w of SAMPLE_WISHLIST) {
      expect(placeIds.has(w.place)).toBe(true);
      if (w.communityTripId) expect(getCommunityTrip(w.communityTripId)).not.toBeNull();
    }
  });

  it("derives statistics from the trips", () => {
    expect(passportStats(SAMPLE_TRIPS)).toEqual({ countries: 4, places: 10, trips: 6, companions: 8 });
    expect(passportStats([])).toEqual({ countries: 0, places: 0, trips: 0, companions: 0 });
  });

  it("issues one stamp per place visited, newest first", () => {
    const stamps = passportStamps(SAMPLE_TRIPS);
    expect(stamps).toHaveLength(SAMPLE_TRIPS.reduce((n, t) => n + t.places.length, 0));
    expect(new Set(stamps.map((s) => s.id)).size).toBe(stamps.length);
    expect(stamps.map((s) => s.date)).toEqual([...stamps.map((s) => s.date)].sort().reverse());
  });

  it("keeps wishlist countries separate from visited ones", () => {
    const visited = visitedCountries(SAMPLE_TRIPS);
    expect([...visited].sort()).toEqual(["250", "380", "392", "840"]);
    for (const c of wishlistCountries(SAMPLE_WISHLIST, SAMPLE_TRIPS)) expect(visited.has(c)).toBe(false);
  });

  it("selecting Japan reveals the Tokyo trip; a wishlist place reveals its saved inspiration", () => {
    const japan = resolveSelection({ kind: "country", id: "392" }, SAMPLE_TRIPS, SAMPLE_WISHLIST);
    expect(japan?.title).toBe("Japan");
    expect(ids(japan!.trips)).toEqual(["tokyo-friends"]);

    const kyoto = resolveSelection({ kind: "place", id: "kyoto" }, SAMPLE_TRIPS, SAMPLE_WISHLIST);
    expect(ids(kyoto!.trips)).toEqual(["tokyo-friends"]);

    const usa = resolveSelection({ kind: "country", id: "840" }, SAMPLE_TRIPS, SAMPLE_WISHLIST);
    expect(ids(usa!.trips)).toEqual(["yosemite-weekend", "california-coast", "new-york-december"]);

    const santorini = resolveSelection({ kind: "place", id: "santorini" }, SAMPLE_TRIPS, SAMPLE_WISHLIST);
    expect(santorini?.trips).toEqual([]);
    expect(santorini?.wishlist.map((w) => w.place)).toEqual(["santorini"]);
    expect(resolveSelection(null, SAMPLE_TRIPS, SAMPLE_WISHLIST)).toBeNull();
  });

  it("every country exists in the bundled Natural Earth map", () => {
    const require = createRequire(import.meta.url);
    const atlas = JSON.parse(readFileSync(require.resolve("world-atlas/countries-110m.json"), "utf8"));
    const mapIds = new Set(atlas.objects.countries.geometries.map((g: { id?: string }) => g.id));
    for (const id of Object.keys(COUNTRIES)) expect(mapIds.has(id), id).toBe(true);
  });

  it("formats date ranges without timezone drift", () => {
    expect(formatTripDates("2025-10-17", "2025-10-19")).toBe("Oct 17–19, 2025");
    expect(formatTripDates("2024-12-27", "2025-01-02")).toBe("Dec 27 – Jan 2, 2025");
  });
});
