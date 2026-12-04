import Link from "next/link";
import { Container } from "@/components/ui/primitives";
import { Logo } from "./logo";

const COLUMNS = [
  {
    title: "Plan",
    links: [
      { href: "/plan", label: "Plan a trip" },
      { href: "/trips", label: "My Trips" },
      { href: "/#how-it-works", label: "How it works" },
    ],
  },
  {
    title: "Previews",
    links: [
      { href: "/community", label: "Community Hub" },
      { href: "/my-world", label: "My World" },
      { href: "/#ecosystem", label: "What's next" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="bg-midnight text-white/70">
      <Container className="grid gap-10 py-14 text-sm sm:grid-cols-[1.5fr_1fr_1fr]">
        <div>
          <Logo inverse />
          <p className="mt-4 font-display text-lg text-white italic">Every trip, in sync.</p>
          <p className="mt-6 max-w-xs leading-relaxed">
            Built at UC Berkeley for the SCET Challenge Lab. Community Hub and My World use sample content.
          </p>
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <p className="board text-lilac">{col.title}</p>
            <ul className="mt-4 space-y-2.5">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="transition-colors hover:text-white">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </Container>
      <Container className="flex flex-col gap-2 border-t border-white/10 py-6 text-xs text-white/50 sm:flex-row sm:justify-between">
        <p>
          Footage from Pexels, photos from Unsplash and Wikimedia Commons, map data from Natural Earth.{" "}
          <a href="/credits" className="underline decoration-white/30 underline-offset-4 hover:text-white">
            Credits
          </a>
        </p>
        <p>Prices shown in TripSync are estimates unless marked otherwise.</p>
      </Container>
    </footer>
  );
}
