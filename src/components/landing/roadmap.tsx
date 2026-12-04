import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/primitives";
import { LIBRARY, type PhotoKey } from "@/content/photos";
import { cn } from "@/lib/cn";

type Status = "available" | "preview" | "later";

const STATUS: Record<Status, { label: string; className: string }> = {
  available: { label: "Available now", className: "bg-success-soft text-success" },
  preview: { label: "Interactive preview", className: "bg-peach text-ink" },
  later: { label: "Coming later", className: "bg-mist text-ink-muted" },
};

/** The ecosystem, with an honest status for each stage. */
const STAGES: { stage: string; title: string; body: string; status: Status; href?: string; photo: PhotoKey }[] = [
  {
    stage: "Discover",
    title: "Community Hub",
    body: "Trip ideas from fellow travelers and campus communities.",
    status: "preview",
    href: "/community",
    photo: "tokyoAlley",
  },
  {
    stage: "Plan",
    title: "Trip HQ",
    body: "Check-ins, Group Sync, getaways, itinerary, budget, decisions and tasks.",
    status: "available",
    href: "/plan",
    photo: "friendsPlanning",
  },
  {
    stage: "Travel",
    title: "On-trip concierge",
    body: "Heads-ups and plan B suggestions while you're away.",
    status: "later",
    photo: "goldenGateDay",
  },
  {
    stage: "Remember",
    title: "My World",
    body: "A travel passport, map and albums of everywhere you've been together.",
    status: "preview",
    href: "/my-world",
    photo: "kyotoStreet",
  },
];

export function Roadmap() {
  return (
    <section id="ecosystem" className="scroll-mt-20 border-t border-line">
      <Container className="py-20 md:py-28">
        <div className="max-w-2xl">
          <p className="board text-brand">Discover · Plan · Travel · Remember</p>
          <h2 className="mt-4 font-display text-4xl leading-tight font-medium tracking-tight text-balance sm:text-5xl">
            Your trips, start to <em className="font-normal text-brand italic">story.</em>
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-ink-muted">
            Planning is live today. Explore where TripSync is headed in the interactive previews, built with sample content.
          </p>
        </div>

        <ol className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STAGES.map((s, i) => {
            const photo = LIBRARY[s.photo];
            const body = (
              <>
                <div className="relative aspect-[4/3] overflow-hidden">
                  <Image
                    src={photo.src}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                    className={cn("object-cover transition-transform duration-700 ease-out-soft", s.href && "motion-safe:group-hover:scale-105", s.status === "later" && "grayscale-[60%]")}
                  />
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <p className="board text-ink-faint">
                    {String(i + 1).padStart(2, "0")} · {s.stage}
                  </p>
                  <h3 className="mt-2 flex items-center gap-1 font-display text-2xl font-medium">
                    {s.title}
                    {s.href ? <ArrowUpRight aria-hidden="true" className="size-5 text-brand opacity-0 transition-opacity group-hover:opacity-100" /> : null}
                  </h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-muted">{s.body}</p>
                  <span className={cn("board mt-4 self-start rounded-sm px-1.5 py-0.5", STATUS[s.status].className)}>{STATUS[s.status].label}</span>
                </div>
              </>
            );
            return (
              <li key={s.stage} className="overflow-hidden rounded-card border border-line bg-paper">
                {s.href ? (
                  <Link href={s.href} className="group flex h-full flex-col">
                    {body}
                  </Link>
                ) : (
                  <div className="flex h-full flex-col">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      </Container>
    </section>
  );
}
