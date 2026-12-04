"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNextPath } from "@/lib/safe-next";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthState =
  | { status: "idle" }
  | { status: "error"; message: string; fieldErrors?: Partial<Record<"email" | "password", string>> };

const email = z.email("Enter a valid email address.").trim().toLowerCase().max(254);
const signInSchema = z.object({ email, password: z.string().min(1, "Enter your password.").max(72) });
const AUTH_ERRORS: Record<string, string> = {
  invalid_credentials: "That email and password don’t match.",
  email_not_confirmed: "Confirm your email first. Check your inbox for the link.",
  over_request_rate_limit: "Too many attempts. Wait a moment and try again.",
};

function authErrorMessage(error: { code?: string; message: string }) {
  return (error.code && AUTH_ERRORS[error.code]) ?? "We couldn’t sign you in. Please try again.";
}

function fieldErrors(error: z.ZodError) {
  const out: Partial<Record<"email" | "password", string>> = {};
  for (const issue of error.issues) {
    const key = issue.path[0] as "email" | "password";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const next = safeNextPath(formData.get("next"));
  const parsed = signInSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { status: "error", message: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { status: "error", message: authErrorMessage(error) };

  redirect(next);
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}
