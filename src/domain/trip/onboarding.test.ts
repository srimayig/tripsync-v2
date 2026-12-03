import { describe, expect, it } from "vitest";
import { checkinPrompt, memberLandingPath, nextActions } from "@/domain/trip/stage";

const TRIP = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("where a member lands", () => {
  it("sends a new member (no check-in) to start their check-in", () => {
    expect(memberLandingPath(TRIP, "not_started")).toBe(`/trips/${TRIP}/check-in`);
  });

  it("sends a member with an incomplete check-in back to resume it", () => {
    expect(memberLandingPath(TRIP, "draft")).toBe(`/trips/${TRIP}/check-in`);
  });

  it("sends a member who already submitted to Trip HQ", () => {
    expect(memberLandingPath(TRIP, "submitted")).toBe(`/trips/${TRIP}`);
  });
});

describe("Trip HQ check-in prompt", () => {
  it("asks a new member to start", () => {
    expect(checkinPrompt(TRIP, "not_started", null)).toMatchObject({
      title: "Start your check-in",
      cta: "Start check-in",
      href: `/trips/${TRIP}/check-in`,
    });
  });

  it("offers to resume a draft at the saved step", () => {
    const prompt = checkinPrompt(TRIP, "draft", { stepNumber: 4, totalSteps: 12 });
    expect(prompt).toMatchObject({ title: "Finish your check-in", cta: "Resume check-in", href: `/trips/${TRIP}/check-in` });
    expect(prompt?.detail).toContain("step 4 of 12");
  });

  it("still offers to resume a draft whose step is unknown", () => {
    expect(checkinPrompt(TRIP, "draft", null)?.detail).toContain("where you left off");
  });

  it("disappears once the check-in is submitted", () => {
    expect(checkinPrompt(TRIP, "submitted", null)).toBeNull();
  });

  it("matches the Overview's next-action routing", () => {
    for (const status of ["not_started", "draft"] as const) {
      const [first] = nextActions({
        tripId: TRIP,
        stage: "checking_in",
        isOrganizer: false,
        myCheckin: status,
        memberCount: 2,
        pendingCount: 1,
        expectedGroupSize: null,
        conflictCount: 0,
      });
      expect(first.href).toBe(checkinPrompt(TRIP, status, null)?.href);
    }
  });
});
