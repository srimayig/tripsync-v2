import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  generateRecommendations: vi.fn(),
  generateItinerary: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/server/auth", () => ({ requireUser: async () => ({ id: "user", email: null }) }));
vi.mock("@/server/planning", () => ({
  generateRecommendations: mocks.generateRecommendations,
  generateItinerary: mocks.generateItinerary,
  planningDeps: () => ({}),
  selectOption: vi.fn(),
}));

import { buildItineraryAction, exploreGetawaysAction } from "./actions";

const TRIP = "7917d7e2-6c6d-40c7-ba58-f68ef18c9e14";

describe("planning actions", () => {
  beforeEach(() => vi.clearAllMocks());

  it("doesn't repeat a failure the page already shows (regression: message shown twice)", async () => {
    mocks.generateRecommendations.mockResolvedValue({ status: "error", message: "The planner…", recorded: true });
    expect(await exploreGetawaysAction(TRIP, true)).toEqual({});
    expect(mocks.refresh).toHaveBeenCalledTimes(1);

    mocks.generateItinerary.mockResolvedValue({ status: "error", message: "The planner…", recorded: true });
    expect(await buildItineraryAction(TRIP)).toEqual({});
  });

  it("returns failures that aren't stored anywhere else", async () => {
    mocks.generateRecommendations.mockResolvedValue({ status: "error", message: "Limit reached", recorded: false });
    expect(await exploreGetawaysAction(TRIP, true)).toEqual({ error: "Limit reached" });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("re-validates arguments", async () => {
    expect(await exploreGetawaysAction("not-a-uuid", true)).toEqual({ error: expect.any(String) });
    expect(await exploreGetawaysAction(TRIP, "yes" as never)).toEqual({ error: expect.any(String) });
    expect(mocks.generateRecommendations).not.toHaveBeenCalled();
  });
});
