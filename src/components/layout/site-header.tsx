import { LogOut, UserRound } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/login/actions";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/primitives";
import { getCurrentUser } from "@/server/auth";
import { Logo } from "./logo";
import { MobileMenu, NavLinks, type NavItem } from "./nav-links";

/** Community Hub and My World are interactive previews with sample content. */
const PREVIEW_ITEMS: NavItem[] = [
  { href: "/community", label: "Community", badge: "Preview" },
  { href: "/my-world", label: "My World", badge: "Preview" },
];

const PUBLIC_ITEMS: NavItem[] = [{ href: "/#how-it-works", label: "How it works" }, ...PREVIEW_ITEMS];
const overHero = "group-data-[over=true]/header:text-white/85 group-data-[over=true]/header:hover:bg-white/10 group-data-[over=true]/header:hover:text-white";
const MEMBER_ITEMS: NavItem[] = [{ href: "/trips", label: "My Trips" }, ...PREVIEW_ITEMS];

export function SiteHeader() {
  return (
    <header
      data-site-header=""
      className="group/header sticky top-0 z-40 border-b border-line/70 bg-canvas/92 backdrop-blur-md transition-colors duration-300 data-[over=true]:border-transparent data-[over=true]:bg-transparent data-[over=true]:backdrop-blur-none"
    >
      <Container className="relative flex h-16 items-center justify-between gap-4">
        <Logo />
        <Suspense fallback={<div className="h-10 w-40" aria-hidden="true" />}>
          <Navigation />
        </Suspense>
      </Container>
    </header>
  );
}

async function Navigation() {
  const user = await getCurrentUser();
  const items = user ? MEMBER_ITEMS : PUBLIC_ITEMS;

  return (
    <>
      <nav aria-label="Primary" className="hidden flex-1 justify-center lg:flex">
        <NavLinks items={items} />
      </nav>
      <div className="flex items-center gap-1.5">
        {user ? (
          <Link
            href="/account"
            className={`hidden items-center gap-2 rounded-md px-3 py-2 text-sm text-ink-muted transition-colors hover:bg-mist hover:text-ink sm:inline-flex ${overHero}`}
          >
            <UserRound aria-hidden="true" className="size-4" />
            Account
          </Link>
        ) : (
          <Link href="/login" className={`hidden rounded-md px-3 py-2 text-sm text-ink-muted transition-colors hover:bg-mist hover:text-ink sm:inline-flex ${overHero}`}>
            Sign in
          </Link>
        )}
        <ButtonLink href="/plan" className="hidden sm:inline-flex">
          Plan a trip
        </ButtonLink>
        <MobileMenu
          items={user ? [...items, { href: "/account", label: "Account" }] : [...items, { href: "/login", label: "Sign in" }]}
          footer={
            <div className="flex items-center justify-between gap-3">
              <ButtonLink href="/plan">Plan a trip</ButtonLink>
              {user ? (
                <form action={signOut}>
                  <button type="submit" className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm text-ink-muted hover:bg-mist hover:text-ink">
                    <LogOut aria-hidden="true" className="size-4" />
                    Sign out
                  </button>
                </form>
              ) : null}
            </div>
          }
        />
      </div>
    </>
  );
}
