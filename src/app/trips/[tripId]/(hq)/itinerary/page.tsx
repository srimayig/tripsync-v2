import { Map } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/trip-hq/empty-state";

export const metadata: Metadata = { title: "Itinerary" };

export default function ItineraryPage() {
  return (
    <EmptyState
      icon={Map}
      title="Your itinerary takes shape after Group Sync"
      body="Once the group has checked in, TripSync proposes getaway options that fit everyone’s constraints. The one you approve becomes a day-by-day plan here."
      unlocks={[
        "Day-by-day plan with activities, travel and stays",
        "Alternatives for any day or activity",
        "Proposed changes, checked against everyone’s constraints",
      ]}
    />
  );
}
