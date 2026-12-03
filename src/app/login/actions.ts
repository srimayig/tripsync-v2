"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNextPath } from "@/lib/safe-next";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthState =
  | { status: "idle" }
  | { status: "error"; message: string; fieldErrors?: Partial<Record<"name" | "email" | "password", string>> }
  | { status: "check_email"; email: string };

const email = z.email("Enter a valid email address.").trim().toLowerCase().max(254);
const password = z.string().min(8, "Use at least 8 characters.").max(72, "Use at most 72 characters.");

const signInSchema = z.object({ email, password: z.string().min(1, "Enter your password.").max(72) });
const signUpSchema = z.object({
  name: z.string().trim().min(1, "What should your group call you?").max(80, "Keep it under 80 characters."),
  email,
  password,
});

const AUTH_ERRORS: Record<string, string> = {
  invalid_credentials: "That email and password don’t match.",
  email_not_confirmed: "Confirm your email first. Check your inbox for the link.",
  user_already_exists: "An account with this email already exists. Sign in instead.",
  weak_password: "Choose a stronger password.",
  over_email_send_rate_limit: "Too many emails sent recently. Try again in a little while.",
  over_request_rate_limit: "Too many attempts. Wait a moment and try again.",
  signup_disabled: "New sign-ups are currently closed.",
};

function authErrorMessage(error: { code?: string; message: string }) {
  return (error.code && AUTH_ERRORS[error.code]) ?? "We couldn’t sign you in. Please try again.";
}

function fieldErrors(error: z.ZodError) {
  const out: Partial<Record<"name" | "email" | "password", string>> = {};
  for (const issue of error.issues) {
    const key = issue.path[0] as "name" | "email" | "password";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

async function requestOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  // Supabase only redirects to URLs on its allow-list, so a spoofed Host
  // header cannot send confirmation links elsewhere.
  return host ? `${proto}://${host}` : (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000");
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

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const next = safeNextPath(formData.get("next"));
  const parsed = signUpSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { status: "error", message: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const origin = await requestOrigin();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      // Read by the profiles trigger to set the display name.
      data: { display_name: parsed.data.name },
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { status: "error", message: authErrorMessage(error) };

  // With email confirmation off, Supabase signs the user in immediately.
  if (data.session) redirect(next);

  return { status: "check_email", email: parsed.data.email };
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}
