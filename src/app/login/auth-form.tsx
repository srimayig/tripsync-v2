"use client";

import { LoaderCircle, MailCheck } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Field, TextInput } from "@/components/ui/form";
import { signIn, signUp, type AuthState } from "./actions";

const INITIAL: AuthState = { status: "idle" };

export function AuthForm({ mode, next }: { mode: "signin" | "signup"; next: string }) {
  const [state, action, pending] = useActionState(mode === "signup" ? signUp : signIn, INITIAL);
  const errors = state.status === "error" ? state.fieldErrors ?? {} : {};
  const switchHref = `/login?${new URLSearchParams({ mode: mode === "signup" ? "signin" : "signup", next })}`;

  if (state.status === "check_email") {
    return (
      <div className="flex flex-col items-start gap-4">
        <span className="grid size-12 place-items-center rounded-full bg-forest-soft text-forest">
          <MailCheck aria-hidden="true" className="size-6" />
        </span>
        <h2 className="font-display text-2xl font-medium">Check your inbox</h2>
        <p className="leading-relaxed text-ink-muted">
          We sent a confirmation link to <strong className="text-ink">{state.email}</strong>. Open it on this device
          and you’ll land right back where you were going.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="next" value={next} />

      {state.status === "error" ? <Alert>{state.message}</Alert> : null}

      {mode === "signup" ? (
        <Field id="name" label="Your name" hint="Shown to people on your trips." error={errors.name}>
          <TextInput
            id="name"
            name="name"
            autoComplete="given-name"
            required
            maxLength={80}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "name-error" : "name-hint"}
          />
        </Field>
      ) : null}

      <Field id="email" label="Email" error={errors.email}>
        <TextInput
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? "email-error" : undefined}
        />
      </Field>

      <Field
        id="password"
        label="Password"
        hint={mode === "signup" ? "At least 8 characters." : undefined}
        error={errors.password}
      >
        <TextInput
          id="password"
          name="password"
          type="password"
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          required
          minLength={mode === "signup" ? 8 : undefined}
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? "password-error" : mode === "signup" ? "password-hint" : undefined}
        />
      </Field>

      <Button type="submit" size="lg" disabled={pending} className="mt-1 w-full">
        {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
        {mode === "signup" ? "Create account" : "Sign in"}
      </Button>

      <p className="text-center text-sm text-ink-muted">
        {mode === "signup" ? "Already have an account?" : "New to TripSync?"}{" "}
        <Link href={switchHref} className="font-medium text-forest underline underline-offset-4">
          {mode === "signup" ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
