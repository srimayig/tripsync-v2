import { afterEach, describe, expect, it } from "vitest";
import {
  calendarDateInTimeZone,
  daysBetween,
  formatCalendarDate,
  fromDayNumber,
  isCalendarDate,
  localCalendarDate,
  toDayNumber,
} from "@/domain/calendar";
import { EMPTY_FORM, createSubmissionSchema, splitSubmission, type CheckInForm } from "@/domain/checkin/schema";
import { bestDateWindow } from "@/domain/group-sync/reconcile";

// 8:30 pm Pacific on Friday March 19, 2027, which is already Saturday March 20 in UTC.
const US_EVENING = new Date("2027-03-20T03:30:00Z");

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

/** Runs with the process in `tz`, and proves the switch actually took effect. */
function inTimeZone(tz: string) {
  process.env.TZ = tz;
  const offset = new Date("2027-01-15T12:00:00Z").getTimezoneOffset();
  if (tz === "UTC") expect(offset).toBe(0);
  else expect(offset).not.toBe(0);
}

describe("traveler's local date on a US evening", () => {
  it("uses the traveler's calendar day, not the UTC day", () => {
    expect(calendarDateInTimeZone(US_EVENING, "America/Los_Angeles")).toBe("2027-03-19");
    expect(calendarDateInTimeZone(US_EVENING, "America/New_York")).toBe("2027-03-19");
    expect(calendarDateInTimeZone(US_EVENING, "UTC")).toBe("2027-03-20");
  });

  it("matches what a browser in California sees", () => {
    inTimeZone("America/Los_Angeles");
    expect(localCalendarDate(US_EVENING)).toBe("2027-03-19");
    // The bug this guards against: toISOString() is always UTC.
    expect(US_EVENING.toISOString().slice(0, 10)).toBe("2027-03-20");
  });

  it("matches what a UTC server sees, so the two can differ", () => {
    inTimeZone("UTC");
    expect(localCalendarDate(US_EVENING)).toBe("2027-03-20");
  });

  it("handles a US evening on New Year's Eve", () => {
    const nye = new Date("2027-01-01T05:00:00Z"); // 9 pm Dec 31 in California
    expect(calendarDateInTimeZone(nye, "America/Los_Angeles")).toBe("2026-12-31");
    expect(calendarDateInTimeZone(nye, "UTC")).toBe("2027-01-01");
  });
});

describe("calendar dates never shift with the runtime's time zone", () => {
  for (const tz of ["UTC", "America/Los_Angeles", "America/New_York", "Pacific/Honolulu", "Pacific/Kiritimati"]) {
    it(`in ${tz}`, () => {
      inTimeZone(tz);
      expect(formatCalendarDate("2027-03-20")).toBe("Mar 20");
      expect(formatCalendarDate("2027-01-01", { year: "numeric", month: "short", day: "numeric" })).toBe(
        "Jan 1, 2027",
      );
      // Across the US spring-forward (Mar 14, 2027) and fall-back (Nov 7, 2027) weekends.
      expect(daysBetween("2027-03-13", "2027-03-15")).toBe(2);
      expect(daysBetween("2027-11-06", "2027-11-08")).toBe(2);
      for (const d of ["2027-03-14", "2027-11-07", "2028-02-29", "2026-12-31"]) {
        expect(fromDayNumber(toDayNumber(d))).toBe(d);
      }
    });
  }
});

describe("calendar date validation", () => {
  it("accepts real dates and rejects rollovers", () => {
    expect(isCalendarDate("2028-02-29")).toBe(true);
    for (const bad of ["2027-02-29", "2027-02-30", "2027-04-31", "2027-13-01", "2027-3-20", "2027-03-20T00:00"]) {
      expect(isCalendarDate(bad)).toBe(false);
    }
    expect(() => toDayNumber("2027-02-30")).toThrow(RangeError);
  });
});

describe("check-in and Group Sync dates in a US time zone", () => {
  const form = (overrides: Partial<CheckInForm>): CheckInForm => ({
    ...EMPTY_FORM,
    departureCity: "Berkeley, CA",
    budgetDollars: 300,
    budgetIsHard: false,
    atmospheres: ["chill"],
    activities: ["hiking"],
    pace: "balanced",
    transportModes: ["fly"],
    maxTravelHours: 4,
    stayTypes: ["rental"],
    rooming: "shared_room_ok",
    ...overrides,
  });

  it("keeps submitted dates exactly as chosen and counts nights by calendar", () => {
    inTimeZone("America/Los_Angeles");
    const f = form({ dateFlexibility: "fixed", startDate: "2027-03-13", endDate: "2027-03-15", nights: 5 });
    expect(createSubmissionSchema({ destinationMode: "open" }).safeParse(f).success).toBe(true);
    const { answers } = splitSubmission(f);
    expect(answers).toMatchObject({ startDate: "2027-03-13", endDate: "2027-03-15", nights: 2 });
  });

  it("rejects impossible dates on the server", () => {
    const f = form({ dateFlexibility: "fixed", startDate: "2027-02-27", endDate: "2027-02-30" });
    expect(createSubmissionSchema({ destinationMode: "open" }).safeParse(f).success).toBe(false);
  });

  it("finds the same window regardless of the server's zone", () => {
    const ranges = [
      { start: "2027-03-12", end: "2027-03-16" },
      { start: "2027-03-13", end: "2027-03-20" },
    ];
    inTimeZone("UTC");
    const utc = bestDateWindow(ranges, 2);
    inTimeZone("America/Los_Angeles");
    const pacific = bestDateWindow(ranges, 2);
    expect(utc).toEqual({ start: "2027-03-13", end: "2027-03-15", nights: 2, available: 2, outOf: 2 });
    expect(pacific).toEqual(utc);
  });
});
