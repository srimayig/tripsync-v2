import type { GroundedSource } from "./provider";

/**
 * Turns provider grounding metadata into numbered sources and annotates the
 * research text with [n] markers. Only links the provider returned in its
 * grounding metadata are kept, and only https links. URLs or citations
 * written in the model's own text are never treated as sources.
 */

export type RawChunk = {
  web?: { uri?: string; title?: string };
  maps?: { uri?: string; title?: string };
};
export type RawSupport = { segment?: { endIndex?: number; text?: string }; groundingChunkIndices?: number[] };

export const MAX_SOURCES = 30;
const MAX_EXCERPTS = 3;
const MAX_EXCERPT_CHARS = 180;

const TRACKING = /^(utm_\w+|gclid|fbclid|mc_[ce]id|ref|ref_src)$/i;

/**
 * https only. Normalized so the same page isn't listed twice (fragment,
 * tracking parameters and a trailing slash removed), while different pages
 * on the same site, and different provider redirect links, stay distinct:
 * pages are only merged when their URLs are the same.
 */
export function normalizeSourceUrl(uri: string | undefined): string | null {
  if (!uri) return null;
  try {
    const url = new URL(uri);
    if (url.protocol !== "https:" || uri.length > 2048) return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
    if (url.pathname.length > 1 && url.pathname.endsWith("/")) url.pathname = url.pathname.slice(0, -1);
    return url.toString();
  } catch {
    return null;
  }
}

const cleanTitle = (title: string | undefined, url: string) =>
  (title?.replace(/\s+/g, " ").trim() || new URL(url).hostname).slice(0, 300);

export function extractSources(chunks: RawChunk[] | undefined): {
  sources: GroundedSource[];
  /** chunk index → source ref (1-based), for annotating supports. */
  refByChunk: Map<number, number>;
} {
  const sources: GroundedSource[] = [];
  const refByUrl = new Map<string, number>();
  const refByChunk = new Map<number, number>();
  (chunks ?? []).forEach((chunk, index) => {
    const kind = chunk.web ? "web" : chunk.maps ? "maps" : null;
    const raw = chunk.web ?? chunk.maps;
    const url = normalizeSourceUrl(raw?.uri);
    if (!kind || !url) return;
    let ref = refByUrl.get(url);
    if (ref === undefined) {
      if (sources.length >= MAX_SOURCES) return;
      ref = sources.length + 1;
      refByUrl.set(url, ref);
      sources.push({ ref, kind, title: cleanTitle(raw?.title, url), url });
    }
    refByChunk.set(index, ref);
  });
  return { sources, refByChunk };
}

/**
 * Attaches, to each source, the research sentences the provider attributed
 * to it. These describe what the source actually supports, so a citation can
 * be checked against the claim it's attached to. Not persisted.
 */
export function attachExcerpts(
  sources: GroundedSource[],
  supports: RawSupport[] | undefined,
  refByChunk: Map<number, number>,
): GroundedSource[] {
  const byRef = new Map<number, string[]>();
  for (const s of supports ?? []) {
    const text = s.segment?.text?.replace(/\s+/g, " ").trim();
    if (!text) continue;
    for (const i of s.groundingChunkIndices ?? []) {
      const ref = refByChunk.get(i);
      if (ref === undefined) continue;
      const list = byRef.get(ref) ?? [];
      const excerpt = text.slice(0, MAX_EXCERPT_CHARS);
      if (list.length < MAX_EXCERPTS && !list.includes(excerpt)) list.push(excerpt);
      byRef.set(ref, list);
    }
  }
  return sources.map((s) => ({ ...s, excerpts: byRef.get(s.ref) ?? [] }));
}

/**
 * Inserts [n] markers after each supported segment. Segment offsets are
 * UTF-8 byte offsets, so the text is processed as bytes.
 */
export function annotate(text: string, supports: RawSupport[] | undefined, refByChunk: Map<number, number>): string {
  const bytes = Buffer.from(text, "utf8");
  const inserts = new Map<number, Set<number>>();
  for (const s of supports ?? []) {
    const end = s.segment?.endIndex;
    if (typeof end !== "number" || end < 0 || end > bytes.length) continue;
    const refs = (s.groundingChunkIndices ?? []).map((i) => refByChunk.get(i)).filter((r): r is number => r !== undefined);
    if (refs.length === 0) continue;
    const set = inserts.get(end) ?? new Set<number>();
    refs.forEach((r) => set.add(r));
    inserts.set(end, set);
  }
  const positions = [...inserts.keys()].sort((a, b) => a - b);
  const parts: Buffer[] = [];
  let last = 0;
  for (const pos of positions) {
    parts.push(bytes.subarray(last, pos));
    parts.push(Buffer.from(` ${[...inserts.get(pos)!].sort((a, b) => a - b).map((r) => `[${r}]`).join("")}`, "utf8"));
    last = pos;
  }
  parts.push(bytes.subarray(last));
  return Buffer.concat(parts).toString("utf8");
}

/**
 * Numbered list of sources for a prompt: titles and what each supports, no
 * URLs to copy. A source with no excerpts supported nothing specific.
 */
export function sourceList(sources: GroundedSource[]): string {
  if (sources.length === 0) return "(no sources were retrieved)";
  return sources
    .map((s) => {
      const head = `[${s.ref}] ${s.title} (${s.kind === "maps" ? "Google Maps place" : "web page"})`;
      const ex = s.excerpts ?? [];
      return `${head}\n    supports: ${ex.length ? ex.map((e) => `"${e}"`).join("; ") : "(nothing specific)"}`;
    })
    .join("\n");
}

/** Google's Search Suggestions HTML, kept only at a plausible size. Rendered sandboxed and unmodified. */
export function searchEntryPointOf(rendered: string | undefined): string | null {
  return rendered && rendered.length <= 20_000 ? rendered : null;
}
