"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";
import { userMessage } from "@/server/errors";
import { createTrip, createTripInput } from "@/server/trips";

export type CreateTripState = {
  error?: string;
  fieldErrors?: Partial<Record<"name" | "destination" | "expectedGroupSize", string>>;
};

export async function createTripAction(_prev: CreateTripState, formData: FormData): Promise<CreateTripState> {
  await requireUser("/plan");

  const parsed = createTripInput.safeParse({
    name: formData.get("name") ?? "",
    destinationMode: formData.get("destinationMode"),
    destination: formData.get("destination") ?? "",
    expectedGroupSize: Number(formData.get("expectedGroupSize")),
  });
  if (!parsed.success) {
    const fieldErrors: CreateTripState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof NonNullable<CreateTripState["fieldErrors"]>;
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { error: "Check the highlighted fields.", fieldErrors };
  }

  let tripId: string;
  try {
    tripId = await createTrip(parsed.data);
  } catch (error) {
    console.error(error);
    return { error: userMessage(error, "We couldn’t create your trip. Please try again.") };
  }
  redirect(`/trips/${tripId}/check-in`);
}
