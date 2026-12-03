import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "@/lib/env";

/**
 * Supabase client for Server Components, Server Functions and Route Handlers.
 * Acts as the signed-in user, so Row Level Security applies to every query.
 */
export async function createSupabaseServerClient() {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    );
  }

  const cookieStore = await cookies();
  // Every auth or data call on this client loads the session, which compares
  // its expiry against Date.now(). With Partial Prefetching, cookies() can
  // resolve during a runtime prerender, so without this the read would run
  // inside the prerender. io() stops the prerender here; the user-specific
  // content behind it renders at request time inside the caller's <Suspense>.
  // It resolves immediately in real requests, Server Actions and route handlers.
  await io();

  return createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot set cookies. The proxy refreshes the
          // session on each request, so this is safe to ignore here.
        }
      },
    },
  });
}
