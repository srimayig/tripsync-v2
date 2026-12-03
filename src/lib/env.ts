import { z } from "zod";

/**
 * Public environment. NEXT_PUBLIC_* values are inlined at build time, so each
 * must be referenced literally (process.env.NEXT_PUBLIC_X) for Next.js to see it.
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_SITE_URL: z.url().optional(),
});

function emptyToUndefined(value: string | undefined) {
  return value === "" ? undefined : value;
}

export const publicEnv = publicEnvSchema.parse({
  NEXT_PUBLIC_SUPABASE_URL: emptyToUndefined(process.env.NEXT_PUBLIC_SUPABASE_URL),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: emptyToUndefined(
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  ),
  NEXT_PUBLIC_SITE_URL: emptyToUndefined(process.env.NEXT_PUBLIC_SITE_URL),
});

export type SupabaseConfig = { url: string; publishableKey: string };

/**
 * Supabase is optional until credentials exist, so public pages (the landing
 * page) build and deploy without it. Features that need it call this and
 * handle `null` explicitly rather than failing at import time.
 */
export function getSupabaseConfig(): SupabaseConfig | null {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}
