import { ArrowRight, Check, PartyPopper } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GroupSyncPanel } from "@/components/trip-hq/group-sync-panel";
import { Alert } from "@/components/ui/form";
import { Eyebrow } from "@/components/ui/primitives";
import { groupReadiness } from "@/domain/planning/readiness";
import { STAGES_IN_ORDER, STAGE_LABEL, deriveStage, nextActions } from "@/domain/trip/stage";
import { cn } from "@/lib/cn";
import { requireUser } from "@/server/auth";
import { getGroupSync, getRoster, getTripForMember } from "@/server/trips";

export default function OverviewPage({ params, searchParams }: PageProps<"/trips/[tripId]">) {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <Overview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Overview({
  params,
  searchParams,
}: Pick<PageProps<"/trips/[tripId]">, "params" | "searchParams">) {
  const [{ tripId }, query] = await Promise.all([params, searchParams]);
  const user = await requireUser(`/trips/${tripId}`);
  const trip = await getTripForMember(tripId, user.id);
  if (!trip) notFound();
  const [roster, sync] = await Promise.all([getRoster(trip.id), getGroupSync(trip)]);

  const me = roster.find((r) => r.isMe);
  const submitted = roster.filter((r) => r.checkin === "submitted").length;
  const stage = deriveStage({
    status: trip.status,
    memberCount: roster.length,
    submittedCount: submitted,
    expectedGroupSize: trip.expectedGroupSize,
  });
  const actions = nextActions({
    tripId: trip.id,
    stage,
    isOrganizer: trip.role === "organizer",
    myCheckin: me?.checkin ?? "not_started",
    memberCount: roster.length,
    pendingCount: roster.length - submitted,
    expectedGroupSize: trip.expectedGroupSize,
    conflictCount: sync.findings.filter((f) => f.kind === "conflict").length,
  });
  // The member's own check-in prompt is shown by the Trip HQ layout on every tab.
  const [primary, ...secondary] = actions.filter((a) => a.id !== "start_checkin" && a.id !== "finish_checkin");
  const expected = Math.max(trip.expectedGroupSize ?? 0, roster.length);
  const readiness = groupReadiness({ expected: trip.expectedGroupSize, joined: roster.length, submitted });

  return (
    <div className="flex flex-col gap-16">
      {query["checked-in"] === "1" && me?.checkin === "submitted" ? (
        <Alert tone="success">
          <span className="inline-flex items-center gap-2">
            <PartyPopper aria-hidden="true" className="size-4" />
            You’re checked in. Group Sync now includes your answers.
          </span>
        </Alert>
      ) : null}

      {/* Up next */}
      <section aria-labelledby="next-heading" className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <Eyebrow>Up next</Eyebrow>
          <h2 id="next-heading" className="sr-only">
            Up next
          </h2>
          {primary ? (
            <Link
              href={primary.href}
              className="group mt-4 flex items-center justify-between gap-6 rounded-card bg-brand p-6 text-white shadow-soft transition-all duration-300 hover:bg-brand-deep hover:shadow-lift sm:p-8"
            >
              <span>
                <span className="board block text-white/70">Next step</span>
                <span className="mt-2 block font-display text-2xl font-medium sm:text-3xl">{primary.title}</span>
                <span className="mt-2 block text-white/80">{primary.detail}</span>
              </span>
              <ArrowRight
                aria-hidden="true"
                className="size-6 shrink-0 transition-transform duration-300 motion-safe:group-hover:translate-x-1"
              />
            </Link>
          ) : (
            <p className="mt-4 text-ink-muted">Nothing else needs you right now. Group Sync updates as people check in.</p>
          )}
          {secondary.length > 0 ? (
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {secondary.map((a) => (
                <li key={a.id}>
                  <Link href={a.href} className="group flex items-center justify-between gap-4 py-4">
                    <span>
                      <span className="block font-medium text-ink">{a.title}</span>
                      <span className="block text-sm text-ink-muted">{a.detail}</span>
                    </span>
                    <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-ink-faint group-hover:text-ink" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {/* Readiness */}
        <div className="rounded-card border border-line bg-paper p-6 sm:p-7">
          <Eyebrow>Group readiness</Eyebrow>
          <p className="mt-4 font-mono text-5xl tabular-nums">
            {submitted}
            <span className="text-2xl text-ink-faint">/{expected}</span>
          </p>
          <p className="mt-1 text-ink-muted">checked in</p>
          <div aria-hidden="true" className="mt-4 flex gap-1.5">
            {Array.from({ length: expected }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-2 flex-1 rounded-full",
                  i < submitted ? "bg-brand" : i < roster.length ? "bg-amber" : "bg-haze",
                )}
              />
            ))}
          </div>
          <p className="mt-3 text-sm text-ink-faint">
            {roster.length} joined
            {readiness.incomplete > 0 ? ` · ${readiness.incomplete} still checking in` : ""}
            {readiness.notJoined > 0 ? ` · ${readiness.notJoined} not joined yet` : ""}
          </p>

          <ol className="mt-8 flex flex-col gap-3" aria-label="Planning stages">
            {STAGES_IN_ORDER.map((s, i) => {
              const currentIndex = STAGES_IN_ORDER.indexOf(stage);
              const done = i < currentIndex;
              const current = i === currentIndex;
              return (
                <li key={s} className="flex items-center gap-3 text-sm" aria-current={current ? "step" : undefined}>
                  <span
                    className={cn(
                      "grid size-6 place-items-center rounded-full border-2",
                      done && "border-brand bg-brand text-white",
                      current && "border-brand text-brand",
                      !done && !current && "border-line text-ink-faint",
                    )}
                  >
                    {done ? <Check aria-hidden="true" className="size-3.5" strokeWidth={3} /> : <span className="text-[11px] font-semibold">{i + 1}</span>}
                  </span>
                  <span className={cn(current ? "font-medium text-ink" : "text-ink-muted")}>{STAGE_LABEL[s]}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Group Sync */}
      <section id="group-sync" aria-labelledby="sync-heading" className="scroll-mt-24">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <Eyebrow>Group Sync</Eyebrow>
            <h2 id="sync-heading" className="mt-3 font-display text-3xl font-medium tracking-tight">
              Where the group lines up
            </h2>
          </div>
          <p className="max-w-sm text-sm text-ink-muted">
            Calculated from submitted check-ins only. Budgets and personal needs are never shown individually.
          </p>
        </div>
        <div className="mt-8">
          <GroupSyncPanel sync={sync} />
        </div>
      </section>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading trip overview" className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
      <div className="h-40 animate-pulse rounded-card bg-mist" />
      <div className="h-40 animate-pulse rounded-card bg-mist/70" />
    </div>
  );
}
