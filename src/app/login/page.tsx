import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Alert } from "@/components/ui/form";
import { PHOTOS } from "@/content/photos";
import { safeNextPath } from "@/lib/safe-next";
import { getCurrentUser } from "@/server/auth";
import { AuthForm } from "./auth-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="grid min-h-[calc(100dvh-4rem)] lg:grid-cols-2">
      <div className="relative hidden lg:block">
        <Image
          src={PHOTOS.alpineLake.src}
          alt={PHOTOS.alpineLake.alt}
          fill
          sizes="50vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-midnight/80 via-transparent" aria-hidden="true" />
        <div className="absolute right-10 bottom-10 left-10 text-white">
          <p className="font-display text-4xl leading-tight">
            Every trip, <em className="text-peach italic">in sync.</em>
          </p>
          <p className="mt-2 text-white/80">The AI travel concierge that gets the whole group to yes.</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-sm">
          <Suspense fallback={<div className="h-96" />}>
            <LoginPanel searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

async function LoginPanel({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const mode = params.mode === "signup" ? "signup" : "signin";

  if (await getCurrentUser()) redirect(next);

  const context = next.startsWith("/invite/")
    ? "You’ve been invited on a trip. Sign in or create an account to join."
    : next.startsWith("/plan")
      ? "Create an account to start planning. It takes ten seconds."
      : null;

  return (
    <>
      <h1 className="font-display text-4xl font-medium tracking-tight">
        {mode === "signup" ? "Create your account" : "Welcome back"}
      </h1>
      {context ? <p className="mt-3 leading-relaxed text-ink-muted">{context}</p> : null}
      {params.error === "link" ? (
        <div className="mt-6">
          <Alert>That link has expired or was already used. Sign in to continue.</Alert>
        </div>
      ) : null}
      <div className="mt-8">
        <AuthForm key={mode} mode={mode} next={next} />
      </div>
    </>
  );
}
