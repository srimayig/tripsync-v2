import { ExternalLink, ListTodo } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddTaskForm } from "@/components/tasks/add-task";
import { TaskControls } from "@/components/tasks/task-controls";
import { EmptyState } from "@/components/trip-hq/empty-state";
import { Eyebrow, Pill } from "@/components/ui/primitives";
import { formatUsd } from "@/domain/money";
import { roundEstimate } from "@/domain/planning/costs";
import { requireUser } from "@/server/auth";
import { getLatestItinerary } from "@/server/planning/queries";
import { getTasks } from "@/server/tasks";
import { getRoster, getTripForMember } from "@/server/trips";

export const metadata: Metadata = { title: "Bookings & Tasks" };

export default function TasksPage({ params }: PageProps<"/trips/[tripId]/tasks">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-[1.5rem] bg-sand" />}>
      <Tasks params={params} />
    </Suspense>
  );
}

const CATEGORY_LABEL = { lodging: "Lodging", transport: "Transport", activity: "Activity", other: "Other" } as const;
const STATUS = {
  todo: { label: "To do", tone: "neutral" },
  in_progress: { label: "In progress", tone: "sun" },
  booked: { label: "Booked by a traveler", tone: "ocean" },
  done: { label: "Done", tone: "forest" },
} as const;

async function Tasks({ params }: Pick<PageProps<"/trips/[tripId]/tasks">, "params">) {
  const { tripId } = await params;
  const user = await requireUser(`/trips/${tripId}/tasks`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  const [tasks, roster, itinerary] = await Promise.all([getTasks(trip.id), getRoster(trip.id), getLatestItinerary(trip.id)]);
  if (tasks === null) {
    return (
      <EmptyState
        icon={ListTodo}
        title="Bookings & Tasks isn’t set up yet"
        body="This feature needs a database update that hasn’t been applied to this environment. TripSync never books anything itself."
        unlocks={["What needs booking, and who’s on it", "Links travelers add", "Status the group can see"]}
      />
    );
  }
  const name = (id: string | null) => {
    const r = roster.find((m) => m.userId === id);
    return r ? (r.isMe ? "You" : r.displayName) : null;
  };
  const isOrganizer = trip.role === "organizer";
  const reported = tasks.reduce((s, t) => s + (t.reportedCents ?? 0), 0);
  const toCheck = tasks.filter((t) => t.needsVerification && (t.status === "booked" || t.reportedCents !== null)).length;

  return (
    <div className="flex flex-col gap-10">
      <section className="max-w-2xl">
        <Eyebrow>Bookings & Tasks</Eyebrow>
        <h2 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">Who’s booking what</h2>
        <p className="mt-3 text-ink-muted">
          TripSync doesn’t book, reserve or check availability. Track what travelers are booking themselves, with
          links they add and amounts they report.
          {itinerary?.perPersonCents != null ? ` The plan’s estimate is about ${formatUsd(roundEstimate(itinerary.perPersonCents))} per person; reported amounts are tracked separately.` : ""}
        </p>
      </section>
      <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr]">
        <AddTaskForm tripId={trip.id} members={roster.map((r) => ({ userId: r.userId, name: r.isMe ? "Me" : r.displayName }))} />
        <section aria-label="Tasks" className="flex flex-col gap-4">
          {tasks.length > 0 ? (
            <p className="text-sm text-ink-muted">
              {tasks.filter((t) => t.status === "done" || t.status === "booked").length} of {tasks.length} booked or done
              {reported > 0 ? ` · ${formatUsd(reported)} reported by travelers (group total, unverified)` : ""}
              {toCheck > 0 ? ` · ${toCheck} still to confirm` : ""}
            </p>
          ) : (
            <p className="text-sm text-ink-muted">No tasks yet. Add what needs booking, like lodging or transport.</p>
          )}
          {tasks.map((t) => (
            <article key={t.id} className="rounded-[1.5rem] border border-line bg-white/50 p-5 shadow-soft">
              <div className="flex flex-wrap items-center gap-2">
                <Pill>{CATEGORY_LABEL[t.category]}</Pill>
                <Pill tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Pill>
                {t.needsVerification && (t.status === "booked" || t.reportedCents !== null) ? <Pill tone="sun">Not yet confirmed</Pill> : null}
              </div>
              <h3 className="mt-3 font-display text-xl font-medium">{t.title}</h3>
              <p className="text-sm text-ink-muted">
                {name(t.assignee) ? `${name(t.assignee)} ${name(t.assignee) === "You" ? "are" : "is"} on it` : "Nobody’s on it yet"}
                {t.reportedCents !== null ? ` · ${formatUsd(t.reportedCents)} reported (traveler-provided)` : ""}
              </p>
              {t.note ? <p className="mt-2 text-sm text-ink">{t.note}</p> : null}
              {t.link ? (
                <a href={t.link} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-flex items-center gap-1 text-sm text-forest hover:underline">
                  Link added by a traveler <ExternalLink aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : null}
              <div className="mt-4">
                <TaskControls
                  tripId={trip.id}
                  taskId={t.id}
                  status={t.status}
                  needsVerification={t.needsVerification}
                  canEdit={t.createdBy === user.id || t.assignee === user.id || isOrganizer}
                  canRemove={t.createdBy === user.id || isOrganizer}
                />
              </div>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}
