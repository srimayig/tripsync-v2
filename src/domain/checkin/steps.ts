import { createSubmissionSchema, type CheckInContext, type CheckInForm } from "./schema";

/**
 * The check-in flow. Each step owns a set of form fields; validation runs the
 * strict submission schema and keeps only the issues for the current step's
 * fields, so step rules and final rules can never drift apart.
 */
export const STEPS = [
  { id: "from", chapter: "trip", fields: ["departureCity"] },
  { id: "destination", chapter: "trip", fields: ["landscapes", "wishlist", "avoid", "openToAlternatives"] },
  { id: "dates", chapter: "trip", fields: ["dateFlexibility", "startDate", "endDate", "nights"] },
  { id: "budget", chapter: "budget", fields: ["budgetDollars", "budgetIsHard"] },
  { id: "vibe", chapter: "style", fields: ["atmospheres"] },
  { id: "activities", chapter: "style", fields: ["activities"] },
  { id: "pace", chapter: "style", fields: ["pace"] },
  { id: "transport", chapter: "logistics", fields: ["transportModes", "driverRole", "maxTravelHours"] },
  { id: "stay", chapter: "logistics", fields: ["stayTypes", "rooming"] },
  { id: "needs", chapter: "logistics", fields: ["dietary", "dietaryNotes", "accessibility", "accessibilityNotes"] },
  { id: "priorities", chapter: "priorities", fields: ["tradeoffs", "nonNegotiables", "notes"] },
  { id: "review", chapter: "priorities", fields: [] },
] as const satisfies readonly { id: string; chapter: string; fields: readonly (keyof CheckInForm)[] }[];

export type StepId = (typeof STEPS)[number]["id"];
export const STEP_IDS = STEPS.map((s) => s.id) as [StepId, ...StepId[]];

export const CHAPTERS = [
  { id: "trip", label: "The trip" },
  { id: "budget", label: "Budget" },
  { id: "style", label: "Your style" },
  { id: "logistics", label: "Logistics" },
  { id: "priorities", label: "Priorities" },
] as const;

export function isStepId(value: unknown): value is StepId {
  return typeof value === "string" && (STEP_IDS as string[]).includes(value);
}

export type FieldErrors = Partial<Record<keyof CheckInForm, string>>;

function collectErrors(form: CheckInForm, ctx: CheckInContext): FieldErrors {
  const result = createSubmissionSchema(ctx).safeParse(form);
  if (result.success) return {};
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as keyof CheckInForm | undefined;
    if (field && !errors[field]) errors[field] = issue.message;
  }
  return errors;
}

export function validateStep(stepId: StepId, form: CheckInForm, ctx: CheckInContext): FieldErrors {
  const step = STEPS.find((s) => s.id === stepId);
  if (!step || step.fields.length === 0) return {};
  const all = collectErrors(form, ctx);
  const fields = new Set<keyof CheckInForm>(step.fields);
  return Object.fromEntries(Object.entries(all).filter(([k]) => fields.has(k as keyof CheckInForm)));
}

/** The first step with a problem, used to send the traveler back from review. */
export function firstInvalidStep(form: CheckInForm, ctx: CheckInContext): StepId | null {
  const all = collectErrors(form, ctx);
  for (const step of STEPS) {
    if (step.fields.some((f) => f in all)) return step.id;
  }
  return null;
}
