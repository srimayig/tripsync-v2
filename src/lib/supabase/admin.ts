import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/env";

/**
 * The server's trusted writer for AI planning. It uses the Supabase secret
 * (service-role) key and bypasses RLS, so:
 *   - it is server-only and never reaches a client bundle;
 *   - it is used ONLY by src/server/planning and src/server/collaboration,
 *     and only AFTER the caller has been authenticated and their
 *     membership/role checked with their own RLS-bound client;
 *   - it may only call the planning and collaboration functions granted to
 *     service_role (private inputs, proposals, applying approved changes).
 * Why it exists: checking plans against every traveler's private budget,
 * writing AI results users can't forge, and keeping usage accounting users
 * can't erase all need a writer that no end user controls.
 */

let client: SupabaseClient | null = null;

export function isAdminConfigured(): boolean {
  return Boolean(getSupabaseConfig() && process.env.SUPABASE_SECRET_KEY?.trim());
}

export function getAdminClient(): SupabaseClient {
  const config = getSupabaseConfig();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!config || !key) throw new Error("SUPABASE_SECRET_KEY is not configured.");
  client ??= createClient(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}
