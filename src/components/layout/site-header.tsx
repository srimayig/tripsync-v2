import { LogOut } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/login/actions";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/primitives";
import { getCurrentUser } from "@/server/auth";
import { Logo } from "./logo";

const NAV = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#trip-hq", label: "Trip HQ" },
  { href: "/#roadmap", label: "Roadmap" },
] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line/60 bg-ivory/85 backdrop-blur-md">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Logo />
        <nav aria-label="Primary" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="rounded-full px-3.5 py-2 text-sm text-ink-muted transition-colors hover:bg-sand hover:text-ink"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <Suspense fallback={<div className="h-10 w-36" aria-hidden="true" />}>
          <AccountNav />
        </Suspense>
      </Container>
    </header>
  );
}

async function AccountNav() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <div className="flex items-center gap-1">
        <Link
          href="/login"
          className="rounded-full px-3.5 py-2 text-sm text-ink-muted transition-colors hover:bg-sand hover:text-ink"
        >
          Sign in
        </Link>
        <ButtonLink href="/plan">Start planning</ButtonLink>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1">
      <Link
        href="/trips"
        className="rounded-full px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-sand"
      >
        My trips
      </Link>
      <form action={signOut}>
        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm text-ink-muted transition-colors hover:bg-sand hover:text-ink"
        >
          <LogOut aria-hidden="true" className="size-4" />
          <span className="sr-only sm:not-sr-only">Sign out</span>
        </button>
      </form>
    </div>
  );
}
