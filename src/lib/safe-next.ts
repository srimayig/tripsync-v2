/**
 * Validates a post-auth redirect target. Only same-origin relative paths are
 * allowed, which blocks open redirects like `//evil.com` or `https://evil.com`.
 */
export function safeNextPath(value: unknown, fallback = "/trips"): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\\]/.test(value)) return fallback;
  try {
    const url = new URL(value, "https://placeholder.invalid");
    if (url.origin !== "https://placeholder.invalid") return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
