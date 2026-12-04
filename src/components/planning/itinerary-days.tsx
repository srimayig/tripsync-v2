import { BedDouble, Car, Coffee, type LucideIcon, Mountain, Sparkles, Utensils } from "lucide-react";
import Link from "next/link";
import { BookAheadPill } from "@/components/planning/logistics";
import { Refs } from "@/components/planning/parts";
import { Pill } from "@/components/ui/primitives";
import { formatCalendarDate } from "@/domain/calendar";
import { humanizeTimes, splitStartTime } from "@/domain/planning/logistics";
import type { ItineraryItemView, Source } from "@/server/planning/queries";

/** Item type at a glance. Unknown kinds fall back to a neutral mark. */
const KIND_ICON: Partial<Record<string, LucideIcon>> = { activity: Mountain, meal: Utensils, travel: Car, stay: BedDouble, free_time: Coffee };

const SLOT_LABEL: Record<ItineraryItemView["slot"], string> = {
  travel: "Travel",
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
  overnight: "Overnight",
};

/**
 * The day-by-day timeline. Suggested times come from the stored item details;
 * proposal links appear only when `propose` (the proposal page URL) is given.
 */
export function ItineraryDays({
  days,
  items: all,
  sources,
  bookAhead,
  propose,
}: {
  days: { day: number; date: string | null; theme: string }[];
  items: ItineraryItemView[];
  sources: Source[];
  bookAhead: { day: number; title: string }[];
  propose: string | null;
}) {
  const bookAheadKeys = new Set(bookAhead.map((b) => `${b.day}|${b.title}`));
  return (
    <>
      {days.map((d) => {
        const items = all.filter((i) => i.day === d.day);
        return (
          <section key={d.day} aria-labelledby={`day-${d.day}`}>
            <div className="flex items-center gap-4">
              <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-lg bg-midnight font-mono text-2xl text-white">
                {String(d.day).padStart(2, "0")}
              </span>
              <div className="min-w-0">
                <h3 id={`day-${d.day}`} className="font-display text-2xl leading-tight font-medium">
                  Day {d.day}
                  {d.theme ? <span className="text-ink-muted italic"> · {d.theme}</span> : null}
                </h3>
                {d.date ? <p className="board mt-1 text-ink-faint">{formatCalendarDate(d.date)}</p> : null}
              </div>
            </div>
            <ol className="mt-5 ml-7 flex flex-col gap-5 border-l-2 border-brand-soft pl-6">
              {items.map((i) => {
                const KindIcon = KIND_ICON[i.kind] ?? Sparkles;
                const { time, details } = splitStartTime(i.details);
                return (
                  <li key={i.position} className="relative text-sm">
                    <span aria-hidden="true" className="absolute top-0 -left-[2.3rem] grid size-7 place-items-center rounded-full border-2 border-brand-soft bg-paper text-brand">
                      <KindIcon className="size-3.5" />
                    </span>
                    <span className="board text-ink-faint">
                      {time ? (
                        <>
                          <span className="text-ink">{time}</span> ·{" "}
                        </>
                      ) : null}
                      {SLOT_LABEL[i.slot]}
                    </span>
                    <div className="mt-0.5">
                      <p className="font-medium text-ink">
                        {i.title}
                        <Refs refs={i.sourceRefs} sources={sources} />
                        {i.optional ? (
                          <span className="ml-2">
                            <Pill>Optional</Pill>
                          </span>
                        ) : null}
                        {i.kind !== "stay" && bookAheadKeys.has(`${i.day}|${i.title}`) ? (
                          <span className="ml-2">
                            <BookAheadPill />
                          </span>
                        ) : null}
                      </p>
                      {details ? <p className="mt-0.5 text-ink-muted">{humanizeTimes(details)}</p> : null}
                      {i.durationMinutes && i.kind !== "stay" ? (
                        <p className="mt-0.5 text-xs text-ink-faint">
                          About {i.durationMinutes >= 90 ? `${Math.round(i.durationMinutes / 30) / 2} hrs` : `${i.durationMinutes} min`}
                        </p>
                      ) : null}
                      {propose ? (
                        <p className="mt-1 flex gap-3 text-xs">
                          <Link href={`${propose}?type=replace&day=${i.day}&position=${i.position}`} className="text-brand hover:underline">
                            Propose a replacement<span className="sr-only"> for {i.title}</span>
                          </Link>
                          <Link href={`${propose}?type=remove&day=${i.day}&position=${i.position}`} className="text-ink-muted hover:underline">
                            Propose removing<span className="sr-only"> {i.title}</span>
                          </Link>
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
            {propose ? (
              <Link href={`${propose}?type=add&day=${d.day}`} className="mt-3 inline-block text-sm text-brand hover:underline">
                + Propose adding something to day {d.day}
              </Link>
            ) : null}
          </section>
        );
      })}
    </>
  );
}
