import Link from "next/link";

export function Logo() {
  return (
    <Link href="/" className="group inline-flex items-center gap-2" aria-label="TripSync home">
      <svg
        viewBox="0 0 32 32"
        className="size-7 transition-transform duration-500 ease-out-soft motion-safe:group-hover:rotate-12"
        aria-hidden="true"
      >
        <circle cx="16" cy="16" r="15" className="fill-forest" />
        <circle cx="21" cy="11" r="4" className="fill-sun" />
        <path d="M4 22 L12 14 L17 19 L21 15 L28 22 Z" className="fill-ivory" />
      </svg>
      <span className="font-display text-xl font-semibold tracking-tight text-ink">TripSync</span>
    </Link>
  );
}
