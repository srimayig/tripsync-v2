import { Check, LogOut, Lock, Mail } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/login/actions";
import { Container } from "@/components/ui/primitives";
import { requireUser } from "@/server/auth";
import { hasSavedPreferences } from "@/server/checkins";

export const metadata: Metadata = { title: "Account" };

export default function AccountPage() {
  return (
    <Container className="max-w-3xl py-12 md:py-16">
      <p className="board text-brand">Account</p>
      <h1 className="mt-3 font-display text-5xl font-medium tracking-tight">Your profile</h1>
      <Suspense fallback={<div aria-hidden="true" className="mt-10 h-64 animate-pulse rounded-card bg-mist" />}>
        <AccountDetails />
      </Suspense>
    </Container>
  );
}

async function AccountDetails() {
  const user = await requireUser("/account");
  const saved = await hasSavedPreferences(user.id);
  return (
    <div className="mt-10 divide-y divide-line rounded-card border border-line bg-paper">
      <div className="flex items-center gap-4 p-6">
        <Mail aria-hidden="true" className="size-5 text-brand" />
        <div className="min-w-0">
          <p className="board text-ink-faint">Signed in as</p>
          <p className="mt-0.5 truncate font-medium">{user.email ?? "Email not available"}</p>
        </div>
      </div>
      <div className="flex items-start gap-4 p-6">
        {saved ? <Check aria-hidden="true" className="mt-0.5 size-5 text-success" /> : <Lock aria-hidden="true" className="mt-0.5 size-5 text-ink-faint" />}
        <div>
          <p className="font-medium">Saved travel style</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
            {saved
              ? "Your travel style is saved privately, visible only to you, and prefills your next check-in. Your budget is never saved here; you set it fresh for each trip."
              : "Not saved. At the end of a check-in, choose “Remember my travel style for next time” to prefill future check-ins."}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-muted">
          Looking for your trips? <Link href="/trips" className="font-medium text-brand hover:text-brand-deep">Go to My Trips</Link>
        </p>
        <form action={signOut}>
          <button type="submit" className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm font-medium hover:border-coral/50 hover:text-coral-ink">
            <LogOut aria-hidden="true" className="size-4" /> Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
