import { Receipt } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/trip-hq/empty-state";

export const metadata: Metadata = { title: "Budget" };

export default function BudgetPage() {
  return (
    <EmptyState
      icon={Receipt}
      title="No costs yet, and no guesses"
      body="The budget fills in from your approved plan. Every line will say whether it’s an estimate, a verified price, unavailable, or booked. Totals are calculated by code, never by AI."
      unlocks={[
        "All-in cost per person, broken down",
        "Estimated vs. verified vs. booked, clearly labeled",
        "Private affordability checks against each traveler’s limit",
        "Cost impact of every proposed change",
      ]}
    />
  );
}
