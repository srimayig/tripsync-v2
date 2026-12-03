"use client";

import { Compass, LayoutDashboard, Lightbulb, ListTodo, Map, Receipt, Users, Vote, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useParams, useSelectedLayoutSegment } from "next/navigation";
import { cn } from "@/lib/cn";

const TABS: { segment: string | null; label: string; icon: LucideIcon; href: string }[] = [
  { segment: null, label: "Overview", icon: LayoutDashboard, href: "" },
  { segment: "inspiration", label: "Inspiration", icon: Lightbulb, href: "/inspiration" },
  { segment: "getaways", label: "Getaways", icon: Compass, href: "/getaways" },
  { segment: "itinerary", label: "Itinerary", icon: Map, href: "/itinerary" },
  { segment: "budget", label: "Budget", icon: Receipt, href: "/budget" },
  { segment: "decisions", label: "Decisions", icon: Vote, href: "/decisions" },
  { segment: "travelers", label: "Travelers", icon: Users, href: "/travelers" },
  { segment: "tasks", label: "Bookings & Tasks", icon: ListTodo, href: "/tasks" },
];

export function TripTabs() {
  const { tripId } = useParams<{ tripId: string }>();
  const active = useSelectedLayoutSegment();

  return (
    <nav aria-label="Trip sections" className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b border-line">
        {TABS.map((tab) => {
          const current = tab.segment === active;
          const Icon = tab.icon;
          return (
            <li key={tab.label}>
              <Link
                href={`/trips/${tripId}${tab.href}`}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "relative inline-flex items-center gap-2 px-3.5 py-3 text-sm font-medium transition-colors",
                  current ? "text-ink" : "text-ink-muted hover:text-ink",
                )}
              >
                <Icon aria-hidden="true" className="size-4" />
                {tab.label}
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-forest transition-transform duration-300",
                    current ? "scale-x-100" : "scale-x-0",
                  )}
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function TripTabsFallback() {
  return (
    <div aria-hidden="true" className="flex gap-1 border-b border-line py-3">
      {TABS.map((t) => (
        <span key={t.label} className="px-3.5 text-sm text-ink-faint">
          {t.label}
        </span>
      ))}
    </div>
  );
}
