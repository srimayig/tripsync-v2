"use client";

import { LoaderCircle } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Field, TextInput } from "@/components/ui/form";
import { signIn, type AuthState } from "./actions";

const INITIAL: AuthState = { status: "idle" };

/** Sign-in only: TripSync is a closed beta and accounts are created by the team. */
export function AuthForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, INITIAL);
  const errors = state.status === "error" ? state.fieldErrors ?? {} : {};

  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="next" value={next} />

      {state.status === "error" ? <Alert>{state.message}</Alert> : null}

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

      <Field id="password" label="Password" error={errors.password}>
        <TextInput
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? "password-error" : undefined}
        />
      </Field>

      <Button type="submit" size="lg" disabled={pending} className="mt-1 w-full">
        {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
        Sign in
      </Button>

      <p className="text-center text-sm text-ink-muted">
        TripSync is in a closed beta. Accounts are set up by the TripSync team, so ask the person who invited you if
        you need one.
      </p>
    </form>
  );
}
