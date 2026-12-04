import { ACCESSIBILITY, DIETARY } from "@/domain/checkin/options";
import { humanizeTimes, splitStartTime, type StoredLogistics } from "./logistics";

/**
 * Booking and preparation tasks suggested from the latest itinerary,
 * derived deterministically (no AI). A suggestion becomes a task only when a
 * member adds it; added tasks start as "to do" and unconfirmed, and are never
 * changed or removed when the itinerary changes. Suggestions that match an
 * existing task's title are not offered again.
 */

export type TaskCategory = "lodging" | "transport" | "activity" | "other";

export type TaskSuggestion = {
  /** Stable for the same itinerary content, so an Add click maps to one suggestion. */
  key: string;
  category: TaskCategory;
  title: string;
  note: string;
};

export type SuggestionInput = {
  version: number;
  items: { day: number; kind: string; title: string; details: string; optional: boolean }[];
  logistics: StoredLogistics | null;
  needsAddressed: { need: string; how: string }[];
  verificationNeeded: string[];
};

const TITLE_MAX = 120;
const NOTE_MAX = 500;

const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

/** Lowercased letters and digits only, for matching titles. */
export function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const NEED_LABEL: Record<string, string> = Object.fromEntries([...DIETARY, ...ACCESSIBILITY].map((o) => [o.id, o.label]));

export function suggestTasks(input: SuggestionInput): TaskSuggestion[] {
  const from = `Suggested from itinerary version ${input.version}. Nothing is booked until someone books it and marks it here.`;
  const out: Omit<TaskSuggestion, "key">[] = [];
  const add = (category: TaskCategory, title: string, detail: string) =>
    out.push({ category, title: clip(title, TITLE_MAX), note: clip(detail ? `${humanizeTimes(detail)} ${from}` : from, NOTE_MAX) });
  const L = input.logistics;

  // Where to stay.
  if (L) {
    const r = L.stay.recommended;
    const price = r.totalUsd !== null ? ` Estimated about $${r.totalUsd} for the group; check the real price.` : "";
    const review = L.review.stay ? " The plan changed after this was suggested; check it still matches." : "";
    add("lodging", `Reserve the stay: ${r.name}`, `${r.area}. ${r.sleeping}.${price} Check-in: ${L.stay.checkIn}.${review}`);
  } else {
    const stay = input.items.find((i) => i.kind === "stay");
    if (stay) add("lodging", `Reserve the stay: ${stay.title}`, "");
  }

  // Getting there and back.
  if (L) {
    const { there, back } = L.transport;
    const modes = new Set([there.mode, back.mode]);
    const review = L.review.transport ? " The plan changed after this was suggested; check it still matches." : "";
    if (modes.has("drive")) add("transport", "Confirm drivers and cars", `Decide who drives and whose cars go. There: ${there.route}, leave ${there.departureWindow}.${review}`);
    if (modes.has("fly")) add("transport", "Book flights", `There: ${there.route}, ${there.departureWindow}. Back: ${back.route}, ${back.departureWindow}. Compare fares before booking.${review}`);
    if (modes.has("transit")) add("transport", "Book train or bus tickets", `There: ${there.route}, ${there.departureWindow}. Back: ${back.route}, ${back.departureWindow}.${review}`);
    if (L.transport.parking.trim()) add("transport", "Sort out parking", L.transport.parking);
  }

  // Things that usually need a reservation ahead of time, if still in the plan.
  const present = new Map(input.items.map((i) => [`${i.day}|${i.title}`, i]));
  for (const b of L?.bookAhead ?? []) {
    const item = present.get(`${b.day}|${b.title}`);
    if (!item) continue;
    const { details } = splitStartTime(item.details);
    if (item.kind === "meal") add("other", `Reserve a table: ${item.title} (day ${b.day})`, details);
    else if (item.kind === "travel") add("transport", `Book: ${item.title} (day ${b.day})`, details);
    else add("activity", `Reserve: ${item.title} (day ${b.day})`, details);
  }

  // Dietary and accessibility needs: the plan says how, someone confirms.
  for (const n of input.needsAddressed) {
    add("other", `Confirm ${NEED_LABEL[n.need] ?? n.need} arrangements`, n.how);
  }

  for (const p of L?.preparation ?? []) add("other", p, "");
  for (const v of input.verificationNeeded) add("other", v, "");

  // One suggestion per title.
  const seen = new Set<string>();
  return out
    .filter((s) => {
      const k = normalizeTitle(s.title);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((s) => ({ ...s, key: normalizeTitle(s.title).slice(0, 80) }));
}

/** Suggestions not already covered by an existing task (matched by title). */
export function pendingSuggestions(suggestions: TaskSuggestion[], existingTitles: string[]): TaskSuggestion[] {
  const taken = new Set(existingTitles.map(normalizeTitle));
  return suggestions.filter((s) => !taken.has(normalizeTitle(s.title)));
}
