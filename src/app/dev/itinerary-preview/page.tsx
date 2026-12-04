import { readFileSync } from "node:fs";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ItineraryDays } from "@/components/planning/itinerary-days";
import { StaySection, TransportSection } from "@/components/planning/logistics";
import { SuggestedTasks } from "@/components/tasks/suggested-tasks";
import { storedLogistics } from "@/domain/planning/logistics";
import { suggestTasks } from "@/domain/planning/task-suggestions";
import type { ItineraryItemView } from "@/server/planning/queries";

/**
 * Development-only harness: renders a locally saved itinerary generation
 * (ITINERARY_PREVIEW_FILE, a JSON file with `result.payload`) with the real
 * itinerary components, without a database. Adding tasks does nothing.
 * Returns 404 in production builds.
 */
export default function ItineraryPreviewPage() {
  return (
    <Suspense>
      <Preview />
    </Suspense>
  );
}

async function Preview() {
  await connection();
  if (process.env.NODE_ENV === "production") notFound();
  const file = process.env.ITINERARY_PREVIEW_FILE;
  if (!file) return <p className="p-10">Set ITINERARY_PREVIEW_FILE to a saved generation.</p>;
  const { result } = JSON.parse(readFileSync(file, "utf8")) as {
    result: { payload: { overview: { title: string; overview: string; mealPlan: string; days: { day: number; date: string | null; theme: string }[]; logistics: unknown; needsAddressed: { need: string; how: string }[]; verificationNeeded: string[] }; items: Omit<ItineraryItemView, "sourceRefs" | "durationMinutes"> & { duration_minutes: number | null }[] } };
  };
  const { overview } = result.payload;
  const logistics = storedLogistics.parse(overview.logistics);
  const items = (result.payload.items as unknown as (ItineraryItemView & { duration_minutes: number | null })[]).map((i) => ({
    ...i,
    durationMinutes: i.duration_minutes,
    sourceRefs: [],
  }));
  const suggestions = suggestTasks({ version: 1, items, logistics, needsAddressed: overview.needsAddressed, verificationNeeded: overview.verificationNeeded });

  async function addNothing() {
    "use server";
    return {};
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-10 px-5 py-10">
      <p className="board text-ink-faint">Dev preview · not saved</p>
      <h2 className="font-display text-4xl font-medium">{overview.title}</h2>
      <div className="grid gap-12 lg:grid-cols-[1.6fr_1fr]">
        <div className="flex flex-col gap-10">
          <p className="leading-relaxed text-ink-muted">{overview.overview}</p>
          <div className="flex flex-col gap-6">
            <StaySection logistics={logistics} />
            <TransportSection logistics={logistics} />
          </div>
          <ItineraryDays days={overview.days} items={items} sources={[]} bookAhead={logistics.bookAhead} propose={null} />
          <p className="text-sm text-ink-muted">{overview.mealPlan}</p>
        </div>
        <aside className="flex flex-col gap-6">
          <ul className="list-disc pl-5 text-sm text-ink-muted">
            {logistics.preparation.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </aside>
      </div>
      <SuggestedTasks tripId="preview" version={1} suggestions={suggestions} action={addNothing} />
    </div>
  );
}
