# Private budgets: what's protected, and what can still be inferred

Each traveler's budget (amount, and whether it's firm) is private. This note records what TripSync
does to keep it private and the inference risks that remain. **Those risks are reduced, not
eliminated.** Any feature that tells the group whether a plan "fits" reveals something about the
budgets behind that answer.

## Mitigations in place

- **Storage and access.** Budgets live only in each traveler's own check-in. RLS stops other
  members from reading them, and the API checks (`supabase/tests`, plus the hosted member-session
  checks) confirm it. Cross-traveler reads go through reviewed `SECURITY DEFINER` functions that
  return aggregates only. Budgets appear there only as a coarse band, and only once at least three
  exist.
- **Wording.** Budget results use fixed conflict codes with app-written copy
  (`src/domain/proposals/reconcile.ts`, `BUDGET_FIT_COPY`). The copy never says whose limit was hit,
  what the limit is, how far over a plan is, or how much would need to be saved.
- **Estimates are rounded** (`roundEstimate`), so totals can't be matched exactly against a limit.
- **The AI sees budgets only where it must.** Getaway and itinerary generation receive the group's
  binding limits anonymously (`toAiBrief`), so they can plan within them. Model text is redacted of
  any figure derived from a private budget before it's stored (`redactDeep`).
- **AI alternatives get no budget thresholds** (since Milestone 4 cleanup). The prompt gets neither
  the firm ceiling nor the soft target. It sees only the costs members already see: the current
  plan's per-person estimate, the proposed change's, and the group-safe conflict wording. The model
  generates candidates, and TripSync checks each one privately against every budget, discarding
  any that conflict. "No compatible alternative found" is still a possible, honest result.
- **Rate limits.** Proposals are limited to 20 per member per 24 hours, and AI alternatives to one
  request per proposal within the daily AI limits, which slows systematic probing.

## Residual inference risks

- **Fit/no-fit probing.** A member can propose changes at different costs and watch whether each is
  flagged "over a traveler's firm budget". Members can see per-person estimates, so a series of
  proposals brackets the strictest firm limit. The rate limit and rounding slow this; they don't
  prevent it.
- **Small groups.** With two travelers, "a traveler's" budget can only mean the other person (or
  yourself), so the anonymous wording identifies them in practice.
- **Group-level outcomes.** Seeing that a plan "fits everyone's budget" or "stretches someone's
  budget" reveals a range for the tightest budget, by design.
- **AI-generated amounts.** In getaway and itinerary generation the model knows the binding limits
  and may choose costs at or near them. Redaction covers model text, not structured cost amounts,
  so a generated estimate can equal a private limit. (Alternatives no longer receive limits, which
  removes this path there. In live testing before the cleanup, one alternative estimated a cost
  equal to a traveler's soft budget.) Members can't tell that a number is anyone's budget, but it
  is a possible signal.
- **Changed state.** An approval that becomes "not approvable" after a check-in update shows that
  someone's constraints tightened.

Changes that would reduce these further (for example, coarser fit categories or noise in displayed
estimates) trade off against useful feedback and are not implemented.
