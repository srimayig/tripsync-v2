import { Vote } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/trip-hq/empty-state";

export const metadata: Metadata = { title: "Decisions" };

export default function DecisionsPage() {
  return (
    <EmptyState
      icon={Vote}
      title="Nothing to decide yet"
      body="When someone proposes a change, like a nicer stay or a different day trip, it shows up here with its cost impact, any constraints it would break, and suggested compromises."
      unlocks={[
        "Group proposals and responses",
        "Automatic checks against budgets and non-negotiables",
        "Suggested compromises when something doesn’t fit",
        "A full history of what was decided and why",
      ]}
    />
  );
}
