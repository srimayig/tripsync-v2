"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * Formats an instant (e.g. a `timestamptz`) in the viewer's own time zone.
 * The server doesn't know that zone, so it renders `fallback` and the browser
 * fills in the date after hydration, so there's no mismatch and no wrong day.
 * For calendar dates ("YYYY-MM-DD") use `formatCalendarDate` instead.
 */
export function LocalDate({
  iso,
  options = { month: "short", day: "numeric" },
  fallback = "",
}: {
  iso: string;
  options?: Intl.DateTimeFormatOptions;
  fallback?: string;
}) {
  const text = useSyncExternalStore(
    noopSubscribe,
    () => new Date(iso).toLocaleDateString("en-US", options),
    () => null,
  );
  return (
    <time dateTime={iso}>
      {text ?? fallback}
    </time>
  );
}
