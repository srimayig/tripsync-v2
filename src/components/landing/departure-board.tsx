"use client";

import { useEffect, useState } from "react";

/**
 * A decorative split-flap board of trip ideas. It deliberately has no flight
 * numbers, times, gates or prices, and says "Trip ideas", so it can't be read
 * as live travel information. Static for reduced motion.
 */
const IDEAS = [
  ["YOSEMITE", "CABINS"],
  ["BIG SUR", "ROAD TRIP"],
  ["KYOTO", "TEMPLES"],
  ["NEW YORK", "CITY BREAK"],
  ["POSITANO", "COAST"],
  ["MOAB", "DESERT"],
  ["PARIS", "CAFES"],
  ["TAHOE", "LAKE DAYS"],
] as const;

const ROWS = 3;
const WIDTH = [8, 10];

function Flaps({ text, width, seed }: { text: string; width: number; seed: number }) {
  return (
    <span className="flex gap-px">
      {text
        .padEnd(width, " ")
        .split("")
        .map((ch, i) => (
          <span
            key={`${seed}-${i}`}
            className="grid h-6 w-[1.05rem] place-items-center rounded-[2px] bg-flap font-mono text-[0.8rem] text-peach motion-safe:animate-[flap_0.38s_var(--ease-out-soft)_both] [transform-origin:50%_50%] sm:h-7 sm:w-[1.2rem] sm:text-sm"
            style={{ animationDelay: `${i * 35}ms` }}
          >
            {ch === " " ? " " : ch}
          </span>
        ))}
    </span>
  );
}

export function DepartureBoard() {
  const [start, setStart] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setStart((s) => (s + 1) % IDEAS.length), 4200);
    return () => window.clearInterval(id);
  }, []);

  const rows = Array.from({ length: ROWS }, (_, r) => IDEAS[(start + r) % IDEAS.length]);

  return (
    <figure aria-hidden="true" className="rounded-md bg-midnight/80 p-3 shadow-lift ring-1 ring-white/10 backdrop-blur-sm sm:p-4">
      <div className="flex items-center justify-between gap-6 pb-2">
        <span className="board text-white/70">Trip ideas</span>
        <span className="board text-white/40">Not flight info</span>
      </div>
      <div className="flex flex-col gap-1.5">
        {rows.map((row, r) => (
          <div key={r} className="flex gap-2">
            {row.map((cell, c) => (
              <Flaps key={c} text={cell} width={WIDTH[c]} seed={start * 10 + r} />
            ))}
          </div>
        ))}
      </div>
    </figure>
  );
}
