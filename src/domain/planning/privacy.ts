/**
 * Privacy boundary for anything shown to the whole group.
 *
 * Travelers' budgets are private. The AI is given the binding limits so it
 * can plan within them, and its free text has repeated them back ("the hard
 * cap of $X/person"). Prompting it not to is defense in depth only; this
 * module enforces the rule in code before anything is stored or displayed:
 *
 *   1. Any money amount within 2% of a private budget figure (per person, or
 *      per person × participants) is treated as a disclosure, wherever it
 *      appears in free text.
 *   2. Any money amount in a sentence that talks about budgets, limits or
 *      affordability is treated as a disclosure, even without knowing the
 *      private figures (this rule alone also protects older stored text).
 *
 * A sentence with a disclosure is replaced as a whole, so no fragment of the
 * figure or its arithmetic survives. Estimated trip COSTS are not private and
 * are shown separately in structured cost lines.
 *
 * This prevents direct disclosure. It cannot prevent inference: anyone who
 * sees that a plan costing $X is "over a traveler's limit" learns that some
 * limit is below $X, and repeated generations narrow that down.
 */

export const REDACTED_SENTENCE = "Details omitted to protect travelers’ private budgets.";
export const REDACTED_RESOLUTION =
  "Travelers could privately revisit their budgets, or the group could look for lower-cost options.";

const MONEY = /(?:US\$|\$|USD\s?)\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?[kK]\b)?|\b\d[\d,]*(?:\.\d{1,2})?\s?(?:dollars|USD)\b/g;
/**
 * Phrasings that tie an amount to someone's budget or limit. "Budget" as an
 * adjective ("budget motel from $80") is deliberately not matched: prices
 * are shared information.
 */
const BUDGET_CONTEXT: RegExp[] = [
  // "the/your/their/hard/preferred/per-person budget", "budget of/is/cap"
  /\b(?:the|your|their|its|group'?s?|travell?er'?s?|travell?ers'|everyone'?s|someone'?s|per[- ]person|individual|hard|soft|preferred|stated|total|max(?:imum)?|lowest|tightest)\s+budgets?\b/i,
  /\bbudgets?\s+(?:of|is|was|are|cap|limit|ceiling|max(?:imum)?|target)\b/i,
  // "over/within/exceeds (the) budget", "$400/person budget"
  /\b(?:over|under|within|above|below|exceed(?:s|ed|ing)?|beyond|stretch(?:es|ed|ing)?|blow(?:s|ing)?|fits?)\s+(?:the\s+|their\s+|your\s+|its\s+|everyone'?s\s+|a\s+)?budgets?\b/i,
  /\d\s*(?:\/\s*|\s+per\s+|\s+a\s+)?(?:person|pp|head|each|traveler)?\s+budgets?\b/i,
  // caps, ceilings and limits on spending
  /\b(?:hard|soft|spend(?:ing)?|price|cost|budget|dollar)\s+(?:caps?|limits?|ceilings?|max(?:imum)?)\b/i,
  /\b(?:caps?|ceilings?|limits?)\s+of\b/i,
  // "increase/raise the budget", "keep total spend well below $X"
  /\b(?:increase|raise|raising|increasing|lower|lowering)\s+(?:the\s+|their\s+|your\s+)?(?:budgets?|limits?|caps?)\b/i,
  /\bkeep(?:s|ing)?\b[^.]{0,40}\b(?:below|under|within)\s+(?:about\s+|roughly\s+)?(?:US)?\$/i,
];

/** Each traveler's budget and each binding limit, as private figures in whole dollars. */
export function privacyContext(
  participants: { budget: { maxPerPersonCents: number } | null }[],
  binding: { hardCeilingCents: number | null; softTargetCents: number | null },
  stretch: number,
): PrivacyContext {
  const cents = [
    ...participants.flatMap((p) => (p.budget ? [p.budget.maxPerPersonCents] : [])),
    ...(binding.hardCeilingCents !== null ? [binding.hardCeilingCents] : []),
    ...(binding.softTargetCents !== null
      ? [binding.softTargetCents, Math.round(binding.softTargetCents * (1 + stretch))]
      : []),
  ];
  return { privateDollars: [...new Set(cents.map((c) => Math.round(c / 100)))], participants: participants.length };
}

export type PrivacyContext = {
  /** Private budget figures in whole dollars (each traveler's, and the binding limits). */
  privateDollars: number[];
  participants: number;
};

function parseMoney(token: string): number | null {
  const k = /k\b/i.test(token);
  const n = Number(token.replace(/US\$|USD|dollars|\$|,|\s|k\b|K\b/gi, ""));
  if (!Number.isFinite(n)) return null;
  return k ? n * 1_000 : n;
}

/** Figures that would disclose a private budget: each per person, and as a group total. */
function sensitiveFigures(ctx: PrivacyContext | null): number[] {
  if (!ctx) return [];
  const out = new Set<number>();
  for (const d of ctx.privateDollars) {
    if (!(d > 0)) continue;
    out.add(d);
    if (ctx.participants > 1) out.add(d * ctx.participants);
  }
  return [...out];
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, b * 0.02);

function sentences(text: string): string[] {
  // Keep delimiters so the text can be rebuilt faithfully.
  // Sentence ends are punctuation followed by whitespace, so "$12.50" stays whole.
  return text.match(/[^\n]+?(?:[.!?;]+(?=\s|$)|(?=\n)|$)/g) ?? [text];
}

/** Whether a sentence discloses (or likely discloses) a private budget. */
export function disclosesBudget(sentence: string, ctx: PrivacyContext | null): boolean {
  const amounts = [...sentence.matchAll(MONEY)].map((m) => parseMoney(m[0])).filter((n): n is number => n !== null);
  if (amounts.length === 0) return false;
  if (BUDGET_CONTEXT.some((re) => re.test(sentence))) return true;
  const figures = sensitiveFigures(ctx);
  return amounts.some((a) => figures.some((f) => close(a, f)));
}

/**
 * Removes budget disclosures from one piece of free text. Returns the text
 * unchanged when there's nothing to remove.
 */
export function redactText(text: string, ctx: PrivacyContext | null, replacement = REDACTED_SENTENCE): string {
  if (!text) return text;
  let changed = false;
  const parts = sentences(text).map((s) => {
    if (!disclosesBudget(s, ctx)) return s;
    changed = true;
    return null;
  });
  if (!changed) return text;
  const kept: string[] = [];
  let lastWasRedaction = false;
  for (const p of parts) {
    if (p === null) {
      if (!lastWasRedaction) kept.push(replacement);
      lastWasRedaction = true;
    } else {
      kept.push(p.trim());
      lastWasRedaction = false;
    }
  }
  return kept.filter(Boolean).join(" ").trim();
}

/** Applies `redactText` to every string in a JSON-like value (objects, arrays). */
export function redactDeep<T>(value: T, ctx: PrivacyContext | null, keyReplacements: Record<string, string> = {}): T {
  const walk = (v: unknown, key: string | null): unknown => {
    if (typeof v === "string") return redactText(v, ctx, (key && keyReplacements[key]) || REDACTED_SENTENCE);
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === "object") {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    }
    return v;
  };
  return walk(value, null) as T;
}

/** Resolutions get a constructive replacement instead of a bare notice. */
export const RESOLUTION_KEYS = { resolutions: REDACTED_RESOLUTION };
