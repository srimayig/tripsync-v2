import { z } from "zod";
import { daysBetween, isCalendarDate } from "@/domain/calendar";
import {
  ACCESSIBILITY,
  ACTIVITIES,
  ATMOSPHERES,
  DATE_FLEXIBILITY,
  DIETARY,
  DRIVER_ROLES,
  LANDSCAPES,
  PACES,
  ROOMING,
  STAY_TYPES,
  TRANSPORT_MODES,
  ids,
} from "./options";

/**
 * The check-in is edited as one flat form state. Drafts are parsed leniently
 * (bad or missing values fall back to defaults) so a stale draft can always be
 * resumed; submission is validated strictly with cross-field rules.
 */

export const MIN_BUDGET_DOLLARS = 10;
export const MAX_BUDGET_DOLLARS = 20_000;
export const MAX_WINDOW_DAYS = 180;

const NON_NEGOTIABLE_IDS = [
  "budget",
  "dates",
  "travel_time",
  "transport_modes",
  "stay_types",
  "own_room",
  "dietary",
  "accessibility",
] as const;
export type NonNegotiableId = (typeof NON_NEGOTIABLE_IDS)[number];

const tradeoffValue = z.union([z.literal(-1), z.literal(0), z.literal(1)]);
const isoDate = z.iso.date();

function enumArray<const T extends readonly { id: string }[]>(options: T, max: number) {
  return z
    .array(z.enum(ids(options)))
    .max(max)
    .transform((values) => [...new Set(values)]);
}

const text = (max: number) => z.string().trim().max(max);

/** Every field the check-in edits. Budget is kept separate when persisted. */
const formShape = {
  departureCity: text(80),

  landscapes: enumArray(LANDSCAPES, LANDSCAPES.length),
  wishlist: text(200),
  avoid: text(200),
  openToAlternatives: z.boolean().nullable(),

  dateFlexibility: z.enum(ids(DATE_FLEXIBILITY)).nullable(),
  startDate: z.union([isoDate, z.literal("")]),
  endDate: z.union([isoDate, z.literal("")]),
  nights: z.number().int().min(1).max(14),

  budgetDollars: z.number().int().min(MIN_BUDGET_DOLLARS).max(MAX_BUDGET_DOLLARS).nullable(),
  budgetIsHard: z.boolean().nullable(),

  atmospheres: enumArray(ATMOSPHERES, 3),
  activities: enumArray(ACTIVITIES, 8),
  pace: z.enum(ids(PACES)).nullable(),

  transportModes: enumArray(TRANSPORT_MODES, TRANSPORT_MODES.length),
  driverRole: z.enum(ids(DRIVER_ROLES)).nullable(),
  maxTravelHours: z.union([z.literal(0), z.literal(2), z.literal(4), z.literal(6)]).nullable(),

  stayTypes: enumArray(STAY_TYPES, STAY_TYPES.length),
  rooming: z.enum(ids(ROOMING)).nullable(),

  dietary: enumArray(DIETARY, DIETARY.length),
  dietaryNotes: text(200),
  accessibility: enumArray(ACCESSIBILITY, ACCESSIBILITY.length),
  accessibilityNotes: text(200),

  tradeoffs: z.object({
    cost_vs_comfort: tradeoffValue,
    near_vs_far: tradeoffValue,
    do_vs_rest: tradeoffValue,
  }),
  nonNegotiables: z.array(z.enum(NON_NEGOTIABLE_IDS)).max(NON_NEGOTIABLE_IDS.length),
  notes: text(300),

  rememberPreferences: z.boolean(),
};

const formObject = z.object(formShape);
export type CheckInForm = z.output<typeof formObject>;

export const EMPTY_FORM: CheckInForm = {
  departureCity: "",
  landscapes: [],
  wishlist: "",
  avoid: "",
  openToAlternatives: null,
  dateFlexibility: null,
  startDate: "",
  endDate: "",
  nights: 2,
  budgetDollars: null,
  budgetIsHard: null,
  atmospheres: [],
  activities: [],
  pace: null,
  transportModes: [],
  driverRole: null,
  maxTravelHours: null,
  stayTypes: [],
  rooming: null,
  dietary: [],
  dietaryNotes: "",
  accessibility: [],
  accessibilityNotes: "",
  tradeoffs: { cost_vs_comfort: 0, near_vs_far: 0, do_vs_rest: 0 },
  nonNegotiables: [],
  notes: "",
  rememberPreferences: true,
};

/**
 * Lenient parse for drafts and saved preferences: each field that is missing
 * or invalid falls back to its default instead of failing the whole object.
 */
export function parseDraft(input: unknown): CheckInForm {
  const source = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const result = { ...EMPTY_FORM } as Record<string, unknown>;
  for (const key of Object.keys(formShape) as (keyof CheckInForm)[]) {
    if (!(key in source)) continue;
    const parsed = formShape[key].safeParse(source[key]);
    if (parsed.success) result[key] = parsed.data;
  }
  return result as CheckInForm;
}

// ---------------------------------------------------------------------------
// Derived non-negotiables
// ---------------------------------------------------------------------------

export type NonNegotiableCandidate = { id: NonNegotiableId; label: string; locked: boolean };

/**
 * The constraints a traveler can mark as non-negotiable, derived from their
 * own answers. Dietary and accessibility needs are always hard; a budget the
 * traveler called a hard limit is always hard.
 */
export function nonNegotiableCandidates(form: CheckInForm): NonNegotiableCandidate[] {
  const out: NonNegotiableCandidate[] = [];
  // Budget semantics have one source of truth: the hard/soft answer. A hard
  // limit is always protected; a soft budget is a target the plan may stretch
  // (see SOFT_BUDGET_STRETCH in the planning domain), so it is never also
  // offered as a non-negotiable.
  if (form.budgetDollars !== null && form.budgetIsHard === true) {
    out.push({ id: "budget", label: "Stay within my budget", locked: true });
  }
  if (form.dateFlexibility === "fixed" || form.dateFlexibility === "flexible") {
    out.push({ id: "dates", label: "My available dates", locked: false });
  }
  if (form.maxTravelHours !== null && form.maxTravelHours > 0) {
    out.push({ id: "travel_time", label: `Travel under ${form.maxTravelHours} hours each way`, locked: false });
  }
  if (form.transportModes.length > 0 && form.transportModes.length < TRANSPORT_MODES.length) {
    out.push({ id: "transport_modes", label: "Only the ways of getting there I picked", locked: false });
  }
  if (form.stayTypes.length > 0 && form.stayTypes.length < STAY_TYPES.length) {
    out.push({ id: "stay_types", label: "Only the kinds of stays I picked", locked: false });
  }
  if (form.rooming === "own_room") {
    out.push({ id: "own_room", label: "My own room", locked: false });
  }
  if (form.dietary.length > 0 || form.dietaryNotes) {
    out.push({ id: "dietary", label: "My dietary needs", locked: true });
  }
  if (form.accessibility.length > 0 || form.accessibilityNotes) {
    out.push({ id: "accessibility", label: "My accessibility needs", locked: true });
  }
  return out;
}

/** Keeps only selections that still apply, and always includes locked ones. */
export function normalizeNonNegotiables(form: CheckInForm): NonNegotiableId[] {
  const candidates = nonNegotiableCandidates(form);
  const allowed = new Set(candidates.map((c) => c.id));
  const chosen = new Set(form.nonNegotiables.filter((id) => allowed.has(id)));
  for (const c of candidates) if (c.locked) chosen.add(c.id);
  return candidates.map((c) => c.id).filter((id) => chosen.has(id));
}

// ---------------------------------------------------------------------------
// Strict submission
// ---------------------------------------------------------------------------

export type CheckInContext = { destinationMode: "open" | "known" };

export function createSubmissionSchema(ctx: CheckInContext) {
  return formObject.superRefine((f, issue) => {
    const require = (cond: boolean, path: keyof CheckInForm, message: string) => {
      if (!cond) issue.addIssue({ code: "custom", path: [path], message });
    };

    require(f.departureCity.length >= 2, "departureCity", "Tell us where you’re leaving from.");

    if (ctx.destinationMode === "known") {
      require(f.openToAlternatives !== null, "openToAlternatives", "Let the group know if you’re flexible.");
    }

    require(f.dateFlexibility !== null, "dateFlexibility", "Pick how flexible your dates are.");
    if (f.dateFlexibility === "fixed" || f.dateFlexibility === "flexible") {
      require(f.startDate !== "", "startDate", "Add a start date.");
      require(f.endDate !== "", "endDate", "Add an end date.");
      // Malformed dates already fail the field schema; only compare real ones.
      if (isCalendarDate(f.startDate) && isCalendarDate(f.endDate)) {
        const span = daysBetween(f.startDate, f.endDate);
        require(span >= 1, "endDate", "End date must be after the start date.");
        require(span <= MAX_WINDOW_DAYS, "endDate", "Keep the range within six months.");
        if (f.dateFlexibility === "flexible") {
          require(span >= f.nights, "endDate", `This window is shorter than ${f.nights} nights.`);
        }
      }
    }

    require(f.budgetDollars !== null, "budgetDollars", "Set your maximum all-in budget.");
    require(f.budgetIsHard !== null, "budgetIsHard", "Is this a hard limit?");

    require(f.atmospheres.length >= 1, "atmospheres", "Pick at least one vibe.");
    require(f.pace !== null, "pace", "Pick a pace.");

    require(f.transportModes.length >= 1, "transportModes", "Pick at least one way to get there.");
    if (f.transportModes.includes("drive")) {
      require(f.driverRole !== null, "driverRole", "Let us know if you can drive.");
    }
    require(f.maxTravelHours !== null, "maxTravelHours", "How far are you willing to travel?");

    require(f.stayTypes.length >= 1, "stayTypes", "Pick at least one kind of stay.");
    require(f.rooming !== null, "rooming", "Pick a rooming preference.");
  });
}

export type SubmittedAnswers = Omit<CheckInForm, "budgetDollars" | "budgetIsHard" | "rememberPreferences">;
export type BudgetAnswer = { maxPerPersonCents: number; isHard: boolean };

/** Splits a validated form into shareable answers and the private budget. */
export function splitSubmission(form: CheckInForm): { answers: SubmittedAnswers; budget: BudgetAnswer } {
  const { budgetDollars, budgetIsHard, rememberPreferences: _remember, ...rest } = form;
  void _remember;
  const answers: SubmittedAnswers = {
    ...rest,
    // Normalize fields that no longer apply so stored data stays consistent.
    startDate: form.dateFlexibility === "unsure" ? "" : form.startDate,
    endDate: form.dateFlexibility === "unsure" ? "" : form.endDate,
    nights:
      form.dateFlexibility === "fixed" && isCalendarDate(form.startDate) && isCalendarDate(form.endDate)
        ? Math.min(14, Math.max(1, daysBetween(form.startDate, form.endDate)))
        : form.nights,
    driverRole: form.transportModes.includes("drive") ? form.driverRole : null,
    activities: form.activities,
    nonNegotiables: normalizeNonNegotiables(form),
  };
  return {
    answers,
    budget: { maxPerPersonCents: (budgetDollars ?? 0) * 100, isHard: budgetIsHard === true },
  };
}

/** Strips trip-specific and private fields to get reusable traveler defaults. */
export function toReusablePreferences(form: CheckInForm) {
  return {
    departureCity: form.departureCity,
    atmospheres: form.atmospheres,
    activities: form.activities,
    pace: form.pace,
    transportModes: form.transportModes,
    driverRole: form.driverRole,
    maxTravelHours: form.maxTravelHours,
    stayTypes: form.stayTypes,
    rooming: form.rooming,
    dietary: form.dietary,
    dietaryNotes: form.dietaryNotes,
    accessibility: form.accessibility,
    accessibilityNotes: form.accessibilityNotes,
    tradeoffs: form.tradeoffs,
  } satisfies Partial<CheckInForm>;
}

/**
 * Fields that could identify a traveler or reveal sensitive needs. The
 * database never returns these per traveler to other members; it returns
 * only unlinked aggregates (see get_group_sync_inputs).
 */
export const SENSITIVE_FIELDS = [
  "departureCity",
  "dietary",
  "dietaryNotes",
  "accessibility",
  "accessibilityNotes",
  "notes",
] as const;

export type SharedAnswers = Omit<SubmittedAnswers, (typeof SENSITIVE_FIELDS)[number]>;

/** Parses one anonymized Group Sync record (sensitive fields already removed). */
export function parseSharedAnswers(input: unknown, ctx: CheckInContext): SharedAnswers | null {
  const record = typeof input === "object" && input !== null ? input : {};
  const parsed = parseSubmittedAnswers(
    {
      ...record,
      departureCity: "(withheld)",
      dietary: [],
      dietaryNotes: "",
      accessibility: [],
      accessibilityNotes: "",
      notes: "",
    },
    ctx,
  );
  if (!parsed) return null;
  const shared: Record<string, unknown> = { ...parsed };
  for (const field of SENSITIVE_FIELDS) delete shared[field];
  return shared as SharedAnswers;
}

/** Parses a stored, submitted check-in; returns null if it isn't valid. */
export function parseSubmittedAnswers(input: unknown, ctx: CheckInContext): SubmittedAnswers | null {
  const withPlaceholders = {
    ...(typeof input === "object" && input !== null ? input : {}),
    budgetDollars: MIN_BUDGET_DOLLARS,
    budgetIsHard: false,
    rememberPreferences: false,
  };
  const parsed = createSubmissionSchema(ctx).safeParse(withPlaceholders);
  if (!parsed.success) return null;
  return splitSubmission(parsed.data).answers;
}
