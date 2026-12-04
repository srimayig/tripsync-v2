import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * The TripSync mark: an airplane window at golden hour. Sky, a peach sun on
 * the horizon and a lavender band of land: the view everyone shares on the
 * way somewhere together.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden="true">
      <rect x="5" y="1" width="22" height="30" rx="11" className="fill-midnight" />
      <rect x="8.5" y="4.5" width="15" height="23" rx="7.5" className="fill-sky" />
      <circle cx="16" cy="18" r="4" className="fill-peach" />
      <path d="M8.5 19.5 Q12 17.5 16 19.5 T23.5 19.5 V20 A7.5 7.5 0 0 1 16 27.5 A7.5 7.5 0 0 1 8.5 20 Z" className="fill-brand" />
    </svg>
  );
}

export function Wordmark({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  return (
    <span
      className={cn(
        "font-display text-xl font-semibold tracking-tight",
        inverse ? "text-white" : "text-ink group-data-[over=true]/header:text-white",
        className,
      )}
    >
      Trip<em className={cn("font-medium italic", inverse ? "text-lilac" : "text-brand group-data-[over=true]/header:text-peach")}>Sync</em>
    </span>
  );
}

export function Logo({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link href="/" className="group inline-flex items-center gap-2" aria-label="TripSync home">
      <BrandMark className="transition-transform duration-500 ease-out-soft motion-safe:group-hover:-rotate-6" />
      <Wordmark inverse={inverse} />
    </Link>
  );
}
