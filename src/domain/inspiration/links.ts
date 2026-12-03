import { z } from "zod";

/**
 * Links travelers share as inspiration. TripSync stores the link and what
 * the traveler wrote about it; it never fetches the page, so it never claims
 * to know what a video or post contains, and nothing is scraped. The
 * platform is derived from the host only, to choose a visual treatment.
 */

export const PLATFORMS = ["tiktok", "instagram", "youtube", "web"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABEL: Record<Platform, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
  youtube: "YouTube",
  web: "Website",
};

export type ParsedLink = { url: string; urlKey: string; platform: Platform; host: string };
export type LinkError = "invalid" | "not_https" | "credentials" | "too_long" | "private_host";

export const LINK_ERROR_COPY: Record<LinkError, string> = {
  invalid: "That doesn’t look like a web link. Paste the full link, starting with https://.",
  not_https: "Only secure links (starting with https://) can be shared.",
  credentials: "Links with a username or password in them can’t be shared.",
  too_long: "That link is too long.",
  private_host: "That link points to a private or local address.",
};

/** Query parameters that only track sharing; dropped from stored links and for de-duplication. */
const TRACKING = /^(utm_[a-z]+|si|igsh|igshid|is_from_webapp|sender_device|feature|ref|fbclid|gclid|_r|_t)$/i;

function platformOf(host: string): Platform {
  const is = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (is("tiktok.com")) return "tiktok";
  if (is("instagram.com")) return "instagram";
  if (is("youtube.com") || host === "youtu.be") return "youtube";
  return "web";
}

/** Hosts that only make sense on a local or private network. */
function isPrivateHost(host: string): boolean {
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (/^\[.*\]$/.test(host)) return true; // IPv6 literal
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!v4) return !host.includes(".");
  const [a, b] = [Number(v4[1]), Number(v4[2])];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function parseInspirationLink(input: string): { ok: true; link: ParsedLink } | { ok: false; error: LinkError } {
  const raw = input.trim();
  if (raw.length > 2048) return { ok: false, error: "too_long" };
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: "invalid" };
  }
  if (url.protocol !== "https:") return { ok: false, error: url.protocol === "http:" ? "not_https" : "invalid" };
  if (url.username || url.password) return { ok: false, error: "credentials" };
  const host = url.hostname.toLowerCase();
  if (isPrivateHost(host)) return { ok: false, error: "private_host" };

  url.hash = "";
  // Sharing trackers (device, session) aren't shown to the group.
  for (const name of [...url.searchParams.keys()]) if (TRACKING.test(name)) url.searchParams.delete(name);
  const href = url.toString();
  if (href.length > 2048 || /\s/.test(href)) return { ok: false, error: "too_long" };

  const key = new URL(href);
  key.hostname = host.replace(/^(www|m|vm)\./, "");
  for (const name of [...key.searchParams.keys()]) if (TRACKING.test(name)) key.searchParams.delete(name);
  key.searchParams.sort();
  const urlKey = `${key.hostname}${key.pathname.replace(/\/+$/, "")}${key.search}`.toLowerCase();

  return { ok: true, link: { url: href, urlKey, platform: platformOf(host), host } };
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === "" ? null : s))
    .nullable();

export const inspirationInput = z.object({
  url: z.string().max(2048),
  title: optionalText(120),
  note: optionalText(500),
  place: optionalText(120),
});
export type InspirationInput = z.infer<typeof inspirationInput>;

/**
 * Ideas chosen for planning, as given to the AI: untrusted traveler text,
 * trimmed, with no link (it was never opened) and no author.
 */
export function ideasForPlanning(items: { title: string | null; note: string | null; place: string | null; platform: Platform }[]) {
  return items.slice(0, 8).map((i) => ({
    place: i.place,
    title: i.title,
    note: i.note ? i.note.slice(0, 240) : null,
    sharedFrom: PLATFORM_LABEL[i.platform],
  }));
}
