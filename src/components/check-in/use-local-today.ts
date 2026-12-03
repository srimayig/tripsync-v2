"use client";

import { useSyncExternalStore } from "react";
import { localCalendarDate, type CalendarDate } from "@/domain/calendar";

const noopSubscribe = () => () => {};

/**
 * The traveler's local calendar date, e.g. for a date picker's minimum. Only
 * the browser knows the traveler's time zone, so the server renders null and
 * the browser fills the date in right after hydration. That keeps a UTC server
 * and a US-evening browser from rendering different dates.
 */
export function useLocalToday(): CalendarDate | null {
  return useSyncExternalStore(noopSubscribe, () => localCalendarDate(), () => null);
}
