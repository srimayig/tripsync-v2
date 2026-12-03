/**
 * Detects when recommendations or itineraries were generated from group
 * inputs that have since changed. The snapshot holds only counts and the
 * latest check-in submission time, so it reveals nothing about individuals.
 */

export type InputSnapshot = {
  memberCount: number;
  submittedCount: number;
  /** ISO timestamp of the most recent submitted check-in, or null. */
  lastSubmittedAt: string | null;
};

/** Stable string form, stored with every generated plan. */
export function snapshotRevision(s: InputSnapshot): string {
  return `${s.memberCount}:${s.submittedCount}:${s.lastSubmittedAt ?? "-"}`;
}

export function parseRevision(revision: string): InputSnapshot | null {
  const m = /^(\d+):(\d+):(.+)$/.exec(revision);
  if (!m) return null;
  return { memberCount: Number(m[1]), submittedCount: Number(m[2]), lastSubmittedAt: m[3] === "-" ? null : m[3] };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Why a plan generated at `then` may no longer reflect the group, or [] if it's current. */
export function staleReasons(then: InputSnapshot, now: InputSnapshot): string[] {
  const reasons: string[] = [];
  const joined = now.memberCount - then.memberCount;
  if (joined > 0) reasons.push(`${plural(joined, "traveler has", "travelers have")} joined since this was generated.`);
  if (joined < 0) reasons.push(`${plural(-joined, "traveler has", "travelers have")} left the trip since this was generated.`);
  const newCheckins = now.submittedCount - then.submittedCount;
  if (newCheckins > 0) {
    reasons.push(`${plural(newCheckins, "new check-in", "new check-ins")} came in, so their preferences aren’t reflected.`);
  } else if (
    now.lastSubmittedAt !== null &&
    (then.lastSubmittedAt === null || Date.parse(now.lastSubmittedAt) > Date.parse(then.lastSubmittedAt))
  ) {
    reasons.push("A traveler updated their check-in since this was generated.");
  }
  return reasons;
}
