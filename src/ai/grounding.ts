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
export type RawSupport = { segment?: { endIndex?: number }; groundingChunkIndices?: number[] };

export const MAX_SOURCES = 30;

function safeUrl(uri: string | undefined): string | null {
  if (!uri) return null;
  try {
    const url = new URL(uri);
    return url.protocol === "https:" && uri.length <= 2048 ? url.toString() : null;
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
    const url = safeUrl(raw?.uri);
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

/** Numbered list of sources for a prompt: titles only, no URLs to copy. */
export function sourceList(sources: GroundedSource[]): string {
  if (sources.length === 0) return "(no sources were retrieved)";
  return sources.map((s) => `[${s.ref}] ${s.title} (${s.kind === "maps" ? "Google Maps place" : "web page"})`).join("\n");
}
