import { beforeEach, describe, expect, it, vi } from "vitest";

// The action's collaborators are replaced so these tests exercise the action's
// own decisions: authentication, joining, and where the traveler is sent.
const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  acceptInvitation: vi.fn(),
  getMyCheckinProgress: vi.fn(),
  revalidatePath: vi.fn(),
}));

class RedirectSignal extends Error {
  constructor(readonly url: string) {
    super(`NEXT_REDIRECT ${url}`);
  }
}

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/server/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/server/checkins", () => ({ getMyCheckinProgress: mocks.getMyCheckinProgress }));
vi.mock("@/server/invitations", async () => {
  const { z } = await import("zod");
  return {
    invitationTokenSchema: z.string().regex(/^[0-9a-f]{64}$/),
    acceptInvitation: mocks.acceptInvitation,
  };
});

const { joinTripAction } = await import("./actions");
const { UserFacingError } = await import("@/server/errors");

const TOKEN = "a".repeat(64);
const TRIP = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER = { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", email: "t@example.com" };

async function destinationOf(promise: Promise<unknown>) {
  try {
    const result = await promise;
    return { result };
  } catch (error) {
    if (error instanceof RedirectSignal) return { redirect: error.url };
    throw error;
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(USER);
  mocks.acceptInvitation.mockResolvedValue(TRIP);
});

describe("joining a trip from an invite link", () => {
  it("sends a new member straight to their check-in", async () => {
    mocks.getMyCheckinProgress.mockResolvedValue({ status: "not_started", progress: null });
    expect(await destinationOf(joinTripAction(TOKEN))).toEqual({ redirect: `/trips/${TRIP}/check-in` });
    expect(mocks.acceptInvitation).toHaveBeenCalledWith(TOKEN);
    expect(mocks.getMyCheckinProgress).toHaveBeenCalledWith(TRIP, USER.id);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/trips");
  });

  it("sends a returning member with an incomplete check-in back to resume it", async () => {
    mocks.getMyCheckinProgress.mockResolvedValue({ status: "draft", progress: { stepNumber: 5, totalSteps: 12 } });
    expect(await destinationOf(joinTripAction(TOKEN))).toEqual({ redirect: `/trips/${TRIP}/check-in` });
  });

  it("sends a returning member who already checked in to Trip HQ", async () => {
    mocks.getMyCheckinProgress.mockResolvedValue({ status: "submitted", progress: null });
    expect(await destinationOf(joinTripAction(TOKEN))).toEqual({ redirect: `/trips/${TRIP}` });
  });

  it("sends signed-out visitors to sign in, then back to the invite", async () => {
    mocks.requireUser.mockImplementation(async (next: string) => {
      throw new RedirectSignal(`/login?next=${encodeURIComponent(next)}`);
    });
    expect(await destinationOf(joinTripAction(TOKEN))).toEqual({
      redirect: `/login?next=${encodeURIComponent(`/invite/${TOKEN}`)}`,
    });
    expect(mocks.acceptInvitation).not.toHaveBeenCalled();
  });

  it("rejects a malformed token before touching auth or the database", async () => {
    expect(await destinationOf(joinTripAction("not-a-token"))).toEqual({
      result: { error: "This invite link isn’t valid." },
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.acceptInvitation).not.toHaveBeenCalled();
  });

  it("does not let an unauthorized join through: no redirect, no check-in lookup", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.acceptInvitation.mockRejectedValue(new UserFacingError("This invite link was turned off by the organizer."));
    expect(await destinationOf(joinTripAction(TOKEN))).toEqual({
      result: { error: "This invite link was turned off by the organizer." },
    });
    expect(mocks.getMyCheckinProgress).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("never sends someone to Trip HQ when their check-in status can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getMyCheckinProgress.mockRejectedValue(new Error("network"));
    const outcome = await destinationOf(joinTripAction(TOKEN));
    expect(outcome).toHaveProperty("result.error");
    expect(outcome).not.toHaveProperty("redirect");
  });
});
