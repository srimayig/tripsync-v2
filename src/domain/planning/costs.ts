import { type Cents } from "@/domain/money";

/**
 * Deterministic trip costing. AI proposes cost lines; this module decides
 * what they add up to. All amounts are integer cents.
 *
 * Allocation rules:
 *   - "per_person": the amount is what each participant pays.
 *   - "shared":     the amount is a group total, split across participants.
 *                   Each person's share is rounded *up* so per-person totals
 *                   never understate what someone might pay.
 * A line with no amount is "unknown": it is never treated as $0.
 */

export const COST_CATEGORIES = [
  "transport",
  "lodging",
  "food",
  "activities",
  "local_transport",
  "fees",
  "contingency",
  "other",
] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];

export const COST_CATEGORY_LABEL: Record<CostCategory, string> = {
  transport: "Getting there",
  lodging: "Lodging",
  food: "Food",
  activities: "Activities",
  local_transport: "Getting around",
  fees: "Taxes & fees",
  contingency: "Buffer",
  other: "Other",
};

/** Categories without which a trip's cost can't be called complete. */
export const MATERIAL_CATEGORIES: readonly CostCategory[] = ["transport", "lodging", "food"];

/**
 * How much a cost can be trusted, weakest to strongest:
 *   unknown          – no figure at all
 *   estimated        – model estimate, no supporting source
 *   source_supported – estimate backed by a retrieved source (not a live quote)
 *   verified         – checked against a live price by an integration
 *   confirmed        – booked
 * AI output may only use the first three; the last two require integrations.
 */
export const EVIDENCE_LEVELS = ["unknown", "estimated", "source_supported", "verified", "confirmed"] as const;
export type Evidence = (typeof EVIDENCE_LEVELS)[number];
export const AI_EVIDENCE_LEVELS = ["unknown", "estimated", "source_supported"] as const;

export const EVIDENCE_LABEL: Record<Evidence, string> = {
  unknown: "Unknown",
  estimated: "Estimate",
  source_supported: "Estimate with source",
  verified: "Verified price",
  confirmed: "Booked",
};

export type CostLine = {
  category: CostCategory;
  label: string;
  allocation: "per_person" | "shared";
  amountCents: Cents | null;
  evidence: Evidence;
  sourceRefs: number[];
  note?: string;
};

export type CategoryTotal = { perPersonCents: Cents; unknown: boolean; lines: number };

export type CostSummary = {
  participants: number;
  /** What each participant pays for the lines with known amounts. */
  perPersonCents: Cents;
  /** What the whole group pays for the lines with known amounts. */
  groupTotalCents: Cents;
  byCategory: Record<CostCategory, CategoryTotal>;
  /** Lines without an amount. */
  unknownLines: CostLine[];
  /** Material categories with no line at all, or only unknown lines. */
  missingCategories: CostCategory[];
  /** "complete" only when no line is unknown and every material category is priced. */
  completeness: "complete" | "partial";
  /** Lines dropped because they repeat an earlier line (same category and label). */
  duplicates: CostLine[];
  /** Weakest evidence among the priced lines, or "unknown" if none are priced. */
  weakestEvidence: Evidence;
};

const normalize = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Each participant's share of a shared amount, rounded up to the cent. */
export function shareOf(total: Cents, participants: number): Cents {
  if (!Number.isInteger(participants) || participants < 1) throw new RangeError("participants must be ≥ 1");
  return Math.ceil(total / participants);
}

export function summarizeCosts(lines: readonly CostLine[], participants: number): CostSummary {
  if (!Number.isInteger(participants) || participants < 1) throw new RangeError("participants must be ≥ 1");
  const byCategory = Object.fromEntries(
    COST_CATEGORIES.map((c) => [c, { perPersonCents: 0, unknown: false, lines: 0 }]),
  ) as Record<CostCategory, CategoryTotal>;

  const seen = new Set<string>();
  const duplicates: CostLine[] = [];
  const unknownLines: CostLine[] = [];
  let perPerson = 0;
  let group = 0;
  let weakest: number | null = null;

  for (const line of lines) {
    const key = `${line.category}:${normalize(line.label)}`;
    if (seen.has(key)) {
      duplicates.push(line);
      continue;
    }
    seen.add(key);
    const bucket = byCategory[line.category];
    bucket.lines += 1;

    if (line.amountCents === null || line.evidence === "unknown") {
      bucket.unknown = true;
      unknownLines.push(line);
      continue;
    }
    if (!Number.isInteger(line.amountCents) || line.amountCents < 0) {
      throw new RangeError(`Invalid amount for "${line.label}"`);
    }
    const each = line.allocation === "shared" ? shareOf(line.amountCents, participants) : line.amountCents;
    const total = line.allocation === "shared" ? line.amountCents : line.amountCents * participants;
    bucket.perPersonCents += each;
    perPerson += each;
    group += total;
    const rank = EVIDENCE_LEVELS.indexOf(line.evidence);
    weakest = weakest === null ? rank : Math.min(weakest, rank);
  }

  const missingCategories = MATERIAL_CATEGORIES.filter(
    (c) => byCategory[c].lines === 0 || (byCategory[c].unknown && byCategory[c].perPersonCents === 0),
  );

  return {
    participants,
    perPersonCents: perPerson,
    groupTotalCents: group,
    byCategory,
    unknownLines,
    missingCategories,
    completeness: unknownLines.length === 0 && missingCategories.length === 0 ? "complete" : "partial",
    duplicates,
    weakestEvidence: weakest === null ? "unknown" : EVIDENCE_LEVELS[weakest],
  };
}

// ---------------------------------------------------------------------------
// Budget fit
// ---------------------------------------------------------------------------

/**
 * A soft budget is a target the plan may exceed by up to this fraction before
 * it counts as over someone's preferred budget. Hard budgets have no stretch.
 */
export const SOFT_BUDGET_STRETCH = 0.2;

export type BudgetLimits = {
  /** Lowest hard limit among participants, or null if nobody set one. */
  hardCeilingCents: Cents | null;
  /** Lowest soft (preferred) budget among participants, or null. */
  softTargetCents: Cents | null;
};

export type BudgetFit = "fits" | "stretch" | "over_preferred" | "over_hard" | "unknown";

/**
 * Compares a cost summary to the group's limits. Never claims a plan fits when
 * material costs are unknown, but does report a hard violation as soon as the
 * known costs alone exceed a limit.
 */
export function budgetFit(summary: CostSummary, limits: BudgetLimits): BudgetFit {
  const cost = summary.perPersonCents;
  if (limits.hardCeilingCents !== null && cost > limits.hardCeilingCents) return "over_hard";
  if (summary.completeness === "partial") return "unknown";
  if (limits.softTargetCents !== null) {
    if (cost <= limits.softTargetCents) return "fits";
    if (cost <= Math.floor(limits.softTargetCents * (1 + SOFT_BUDGET_STRETCH))) return "stretch";
    return "over_preferred";
  }
  return "fits";
}

/**
 * Group-facing wording. Says whether the plan fits, never whose limit it hits
 * or by how much, so no one's budget can be inferred from it.
 */
export const BUDGET_FIT_COPY: Record<BudgetFit, { label: string; detail: string }> = {
  fits: {
    label: "Estimated cost fits everyone’s budget",
    detail: "Based on estimated costs, checked privately against every traveler’s budget. Real prices may differ.",
  },
  stretch: {
    label: "Estimated cost is a small stretch for some",
    detail: "Based on estimated costs: within every hard limit, but a little above someone’s preferred budget.",
  },
  over_preferred: {
    label: "Estimated cost is above some preferred budgets",
    detail: "Based on estimated costs: within every hard limit, but well above at least one traveler’s preferred budget.",
  },
  over_hard: {
    label: "Estimated cost is over a traveler’s hard limit",
    detail: "Based on estimated costs, this isn’t affordable for at least one traveler.",
  },
  unknown: {
    label: "Can’t confirm fit yet",
    detail: "Some costs are still unknown, so fit with everyone’s budget can’t be confirmed.",
  },
};

// ---------------------------------------------------------------------------
// Display without false precision
// ---------------------------------------------------------------------------

/** Rounds an estimate for display: to $5 under $100, $10 under $1,000, else $50. */
export function roundEstimate(cents: Cents): Cents {
  const step = cents < 10_000 ? 500 : cents < 100_000 ? 1_000 : 5_000;
  return Math.round(cents / step) * step;
}

/** Whole dollars from an AI response → integer cents, rejecting nonsense. */
export function dollarsToCents(dollars: number | null): Cents | null {
  if (dollars === null || !Number.isFinite(dollars) || dollars < 0) return null;
  return Math.round(dollars) * 100;
}

// ---------------------------------------------------------------------------
// Displayed cost tables that add up
// ---------------------------------------------------------------------------

/** Whole dollars, rounded up so a displayed share never understates. */
const ceilDollars = (cents: Cents) => Math.ceil(cents / 100);

export type CostRow = {
  line: CostLine;
  /** Each person's share in whole dollars, or null when unknown. */
  perPersonDollars: number | null;
  /** For shared lines, the group total in whole dollars. */
  sharedTotalDollars: number | null;
  /** True only when the line is priced at exactly $0 (genuinely free). */
  free: boolean;
  /** True when this line repeats an earlier one and isn't counted. */
  duplicate: boolean;
};

export type CostTableView = {
  rows: CostRow[];
  /** Sum of the displayed per-person rows, so the table always reconciles. */
  perPersonDollars: number;
  completeness: "complete" | "partial";
  missingCategories: CostCategory[];
  /** Whether taxes and fees have an amount (they're often not itemized). */
  feesPriced: boolean;
  /** Per category: the sum of its displayed rows, and whether any of its lines is unknown. */
  byCategory: { category: CostCategory; perPersonDollars: number; unknown: boolean }[];
};

/**
 * What a cost table shows. Every row is whole dollars and the total is the
 * sum of the rows shown, so the numbers on screen always add up. (The
 * total can be up to $1 per line above the to-the-cent figure, never below.)
 */
export function costTable(lines: readonly CostLine[], participants: number): CostTableView {
  const summary = summarizeCosts(lines, participants);
  const dupes = new Set(summary.duplicates);
  const rows = lines.map((line): CostRow => {
    const known = line.amountCents !== null && line.evidence !== "unknown";
    const shareCents = !known ? null : line.allocation === "shared" ? shareOf(line.amountCents!, participants) : line.amountCents!;
    return {
      line,
      perPersonDollars: shareCents === null ? null : ceilDollars(shareCents),
      sharedTotalDollars: known && line.allocation === "shared" ? ceilDollars(line.amountCents!) : null,
      free: known && line.amountCents === 0,
      duplicate: dupes.has(line),
    };
  });
  return {
    rows,
    perPersonDollars: rows.reduce((t, r) => t + (r.duplicate ? 0 : (r.perPersonDollars ?? 0)), 0),
    completeness: summary.completeness,
    missingCategories: summary.missingCategories,
    feesPriced: summary.byCategory.fees.perPersonCents > 0 || lines.some((l) => l.category === "fees" && l.amountCents === 0),
    byCategory: COST_CATEGORIES.flatMap((category) => {
      const own = rows.filter((r) => r.line.category === category && !r.duplicate);
      return own.length === 0
        ? []
        : [{ category, perPersonDollars: own.reduce((t, r) => t + (r.perPersonDollars ?? 0), 0), unknown: own.some((r) => r.perPersonDollars === null) }];
    }),
  };
}

/** "5 estimates", "1 estimate with a source", "2 unknown costs". */
export function evidenceCount(level: Evidence, n: number): string {
  const forms: Record<Evidence, [string, string]> = {
    unknown: ["unknown cost", "unknown costs"],
    estimated: ["estimate", "estimates"],
    source_supported: ["estimate with a source", "estimates with sources"],
    verified: ["verified price", "verified prices"],
    confirmed: ["booked cost", "booked costs"],
  };
  return `${n} ${forms[level][n === 1 ? 0 : 1]}`;
}

export type CategoryChange = {
  category: CostCategory;
  /** Per-person estimate in whole dollars, or null if not priced / unknown. */
  before: number | null;
  after: number | null;
  /** after − before when both are known. */
  change: number | null;
  /** Whether either side has an unknown line in this category. */
  uncertain: boolean;
};

/**
 * Deterministic, category-by-category comparison of two estimates (e.g. the
 * getaway estimate and the itinerary built from it), so differences are
 * explained by data rather than by the AI.
 */
export function compareCategories(before: readonly CostLine[], after: readonly CostLine[], participants: number): CategoryChange[] {
  const a = summarizeCosts(before, participants).byCategory;
  const b = summarizeCosts(after, participants).byCategory;
  const value = (c: CategoryTotal) => (c.lines === 0 || (c.unknown && c.perPersonCents === 0) ? null : ceilDollars(c.perPersonCents));
  return COST_CATEGORIES.filter((c) => a[c].lines > 0 || b[c].lines > 0).map((category) => {
    const x = value(a[category]);
    const y = value(b[category]);
    return {
      category,
      before: x,
      after: y,
      change: x !== null && y !== null ? y - x : null,
      uncertain: a[category].unknown || b[category].unknown,
    };
  });
}

/** "+$12", "−$30", "No change", or "—" when either side isn't priced. */
export function formatChange(change: number | null): string {
  if (change === null) return "—";
  if (change === 0) return "No change";
  return `${change > 0 ? "+" : "−"}$${Math.abs(change).toLocaleString("en-US")}`;
}
