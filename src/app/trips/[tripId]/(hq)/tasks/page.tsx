import { ListTodo } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/trip-hq/empty-state";

export const metadata: Metadata = { title: "Bookings & Tasks" };

export default function TasksPage() {
  return (
    <EmptyState
      icon={ListTodo}
      title="Bookings come after the plan is approved"
      body="TripSync doesn’t book anything or claim availability it hasn’t checked. Once there’s an approved plan, you’ll see what needs booking, who’s on it, and links to book directly."
      unlocks={[
        "What needs booking, and by when",
        "Who’s responsible for each task",
        "Direct links to book with the provider",
        "Reservation status the group can see",
      ]}
    />
  );
}
