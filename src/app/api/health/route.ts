import { connection } from "next/server";
import { getSupabaseConfig } from "@/lib/env";
import { getAiStatus } from "@/ai";

/**
 * Deployment check. Reports which integrations are configured (never their
 * values). "configured" means credentials are present, not that they work.
 */
export async function GET() {
  await connection();
  return Response.json({
    status: "ok",
    integrations: {
      supabase: getSupabaseConfig() ? "configured" : "not_configured",
      // "ready", "disabled" (kill switch), "not_configured" or "misconfigured".
      ai: getAiStatus().state,
    },
  });
}
