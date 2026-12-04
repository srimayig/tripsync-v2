import type { Stamp, StampMotif } from "@/content/samples/passport";
import { COUNTRIES } from "@/content/samples/passport";
import { cn } from "@/lib/cn";

/** Line-art motifs drawn in a 24×24 box. */
const MOTIF: Record<StampMotif, string> = {
  mountain: "M2 19 L9 8 L13 14 L16 10 L22 19 Z",
  city: "M3 20 V11 H7 V20 M8 20 V6 H13 V20 M14 20 V9 H18 V20 M19 20 V13 H21 V20",
  coast: "M2 10 Q5 7 8 10 T14 10 T20 10 M2 15 Q5 12 8 15 T14 15 T20 15 M5 5 A2.5 2.5 0 1 0 5 5.1",
  temple: "M4 9 H20 L17 6 H7 Z M6 13 H18 L16 10.5 H8 Z M8 13 V20 M16 13 V20 M5 20 H19",
  tower: "M12 3 L8 20 M12 3 L16 20 M9.5 13 H14.5 M10.6 8.5 H13.4 M8 20 Q12 15 16 20",
  canal: "M3 16 Q12 4 21 16 M3 16 H21 M2 20 Q5 18 8 20 T14 20 T20 20",
};

/** Ink colors rotate so a page of stamps looks collected, not generated. */
const INKS = ["text-brand", "text-sky-ink", "text-coral-ink", "text-success", "text-brand-deep"];
const TILTS = ["-rotate-6", "rotate-3", "-rotate-2", "rotate-6", "rotate-1", "-rotate-3"];

export function PassportStamp({ stamp, index, className }: { stamp: Stamp; index: number; className?: string }) {
  const date = new Date(`${stamp.date}T12:00:00Z`)
    .toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
    .toUpperCase();
  const round = index % 3 !== 1;
  return (
    <span
      className={cn(
        "relative grid place-items-center border-[2.5px] border-current p-2 text-center opacity-90 transition-transform duration-300 ease-out-soft",
        round ? "size-32 rounded-full" : "h-28 w-36 rounded-lg",
        INKS[index % INKS.length],
        TILTS[index % TILTS.length],
        className,
      )}
    >
      <span aria-hidden="true" className={cn("absolute inset-1.5 border border-current/50", round ? "rounded-full" : "rounded-md")} />
      <span className="relative flex flex-col items-center">
        <span className="board text-[0.5rem] leading-none">{COUNTRIES[stamp.place.country]}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="my-1 size-7 fill-none stroke-current" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
          <path d={MOTIF[stamp.place.motif]} />
        </svg>
        <span className="font-display text-base leading-none font-semibold">{stamp.place.name}</span>
        <span className="mt-1 font-mono text-[0.55rem] tracking-wider">{date}</span>
      </span>
    </span>
  );
}
