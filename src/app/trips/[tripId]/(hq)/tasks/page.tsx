import { BedDouble, Car, ExternalLink, ListTodo, Ticket } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddTaskForm } from "@/components/tasks/add-task";
import { SuggestedTasks } from "@/components/tasks/suggested-tasks";
import { TaskControls } from "@/components/tasks/task-controls";
import { EmptyState } from "@/components/trip-hq/empty-state";
import { Eyebrow, Pill } from "@/components/ui/primitives";
import { formatUsd } from "@/domain/money";
import { roundEstimate } from "@/domain/planning/costs";
import { pendingSuggestions, suggestTasks } from "@/domain/planning/task-suggestions";
import { requireUser } from "@/server/auth";
import { getLatestItinerary } from "@/server/planning/queries";
import { getTasks } from "@/server/tasks";
import { getRoster, getTripForMember } from "@/server/trips";

export const metadata: Metadata = { title: "Bookings & Tasks" };

export default function TasksPage({ params }: PageProps<"/trips/[tripId]/tasks">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-card bg-mist" />}>
      <Tasks params={params} />
    </Suspense>
  );
}

const CATEGORY_LABEL = { lodging: "Lodging", transport: "Transport", activity: "Activity", other: "Other" } as const;
const STATUS = {
  todo: { label: "To do", tone: "neutral" },
  in_progress: { label: "In progress", tone: "warning" },
  booked: { label: "Booked by a traveler", tone: "info" },
  done: { label: "Done", tone: "success" },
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
  const suggestions = itinerary ? pendingSuggestions(suggestTasks(itinerary), tasks.map((t) => t.title)) : [];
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
      {itinerary && suggestions.length > 0 ? (
        <SuggestedTasks
          tripId={trip.id}
          version={itinerary.version}
          suggestions={suggestions.map((s) => ({ key: s.key, category: s.category, title: s.title }))}
        />
      ) : null}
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
            <article key={t.id} className="grid overflow-hidden rounded-card border border-line bg-paper shadow-soft sm:grid-cols-[1fr_7.5rem]">
              <div className="min-w-0 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Pill>
                {t.needsVerification && (t.status === "booked" || t.reportedCents !== null) ? <Pill tone="warning">Not yet confirmed</Pill> : null}
              </div>
              <h3 className="mt-3 font-display text-xl font-medium">{t.title}</h3>
              <p className="text-sm text-ink-muted">
                {name(t.assignee) ? `${name(t.assignee)} ${name(t.assignee) === "You" ? "are" : "is"} on it` : "Nobody’s on it yet"}
                {t.reportedCents !== null ? ` · ${formatUsd(t.reportedCents)} reported (traveler-provided)` : ""}
              </p>
              {t.note ? <p className="mt-2 text-sm text-ink">{t.note}</p> : null}
              {t.link ? (
                <a href={t.link} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-flex items-center gap-1 text-sm text-brand hover:underline">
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
              </div>
              {/* Boarding-pass stub: what kind of booking, and whether anything is confirmed. */}
              <TaskStub category={t.category} status={t.status} unconfirmed={t.needsVerification && (t.status === "booked" || t.reportedCents !== null)} />
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}

const CATEGORY_ICON = { lodging: BedDouble, transport: Car, activity: Ticket, other: ListTodo } as const;

function TaskStub({ category, status, unconfirmed }: { category: keyof typeof CATEGORY_ICON; status: keyof typeof STATUS; unconfirmed: boolean }) {
  const Icon = CATEGORY_ICON[category];
  return (
    <div className="relative flex items-center justify-between gap-3 border-t-2 border-dashed border-line bg-midnight px-5 py-3 text-white sm:flex-col sm:justify-center sm:border-t-0 sm:border-l-2 sm:py-5 sm:text-center">
      <span aria-hidden="true" className="absolute -top-3 -left-3 hidden size-6 rounded-full bg-canvas sm:block" />
      <span aria-hidden="true" className="absolute -bottom-3 -left-3 hidden size-6 rounded-full bg-canvas sm:block" />
      <Icon aria-hidden="true" className="size-6 text-lilac" />
      <span className="board text-white/80">{CATEGORY_LABEL[category]}</span>
      <span className="board text-[0.6rem] text-white/55">{status === "done" ? "Done" : unconfirmed ? "Self-reported" : status === "booked" ? "Reported" : "Not booked"}</span>
    </div>
  );
}
