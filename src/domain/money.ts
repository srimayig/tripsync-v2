/**
 * Money is stored and computed as integer cents to avoid floating-point
 * drift. Budget totals are always computed here, never by AI.
 */
export type Cents = number;

/**
 * How trustworthy a cost is. Only "verified" and "confirmed" may be presented
 * as real prices; nothing should be upgraded from "estimated" without a check
 * against a real source.
 */
export const COST_CONFIDENCE = ["estimated", "verified", "unavailable", "confirmed"] as const;
export type CostConfidence = (typeof COST_CONFIDENCE)[number];

export const COST_CONFIDENCE_LABEL: Record<CostConfidence, string> = {
  estimated: "Estimated",
  verified: "Verified price",
  unavailable: "Price unavailable",
  confirmed: "Booked",
};

export function sumCents(amounts: readonly Cents[]): Cents {
  return amounts.reduce((total, amount) => total + amount, 0);
}

/** Splits a total evenly; the first travelers absorb any leftover cents. */
export function splitEvenly(total: Cents, travelers: number): Cents[] {
  if (!Number.isInteger(travelers) || travelers < 1) {
    throw new RangeError("travelers must be a positive integer");
  }
  const base = Math.floor(total / travelers);
  const remainder = total - base * travelers;
  return Array.from({ length: travelers }, (_, i) => base + (i < remainder ? 1 : 0));
}

export function formatUsd(amount: Cents): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: amount % 100 === 0 ? 0 : 2,
  }).format(amount / 100);
}
