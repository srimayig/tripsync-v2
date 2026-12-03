/**
 * Calendar dates ("YYYY-MM-DD") are days on a wall calendar, not instants in
 * time. They never pass through a time zone: arithmetic runs on UTC day
 * numbers and display formats in UTC, so "2027-03-20" is March 20 for every
 * traveler and every server regardless of where the code runs.
 *
 * The one place a time zone is legitimately involved is deciding what
 * "today" is, which depends on where the traveler is. Use
 * `calendarDateInTimeZone` with the traveler's zone (or `localCalendarDate`
 * in the browser); never derive it from `toISOString()`, which is UTC.
 */

export type CalendarDate = string;

const DAY_MS = 86_400_000;
const PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(date: CalendarDate): [number, number, number] | null {
  const m = PATTERN.exec(date);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  // Rejects rollovers such as 2027-02-30 (which Date would turn into Mar 2).
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? [y, mo, d] : null;
}

export function isCalendarDate(value: string): boolean {
  return parts(value) !== null;
}

/** Whole days since 1970-01-01. Throws on an invalid date. */
export function toDayNumber(date: CalendarDate): number {
  const p = parts(date);
  if (!p) throw new RangeError(`Invalid calendar date: ${date}`);
  return Date.UTC(p[0], p[1] - 1, p[2]) / DAY_MS;
}

export function fromDayNumber(day: number): CalendarDate {
  const t = new Date(day * DAY_MS);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Calendar days from `start` to `end` (nights for a stay). */
export function daysBetween(start: CalendarDate, end: CalendarDate): number {
  return toDayNumber(end) - toDayNumber(start);
}

/** The calendar date at `instant` for someone in `timeZone` (IANA name). */
export function calendarDateInTimeZone(instant: Date, timeZone?: string): CalendarDate {
  const fields = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => fields.find((f) => f.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Today's date where this code runs. In the browser that's the traveler's. */
export function localCalendarDate(now: Date = new Date()): CalendarDate {
  return calendarDateInTimeZone(now);
}

/** Formats a calendar date as-is, e.g. "Mar 20", independent of the runtime's zone. */
export function formatCalendarDate(
  date: CalendarDate,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
): string {
  return new Date(toDayNumber(date) * DAY_MS).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}
