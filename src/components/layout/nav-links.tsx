"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export type NavItem = { href: string; label: string; badge?: string };

function isActive(pathname: string, href: string) {
  if (href.startsWith("/#")) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Primary destinations, highlighted for the current section. */
export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <ul className="flex items-center gap-1">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm transition-colors",
                active ? "font-medium text-ink group-data-[over=true]/header:text-white" : "text-ink-muted hover:bg-mist hover:text-ink group-data-[over=true]/header:text-white/85 group-data-[over=true]/header:hover:bg-white/10 group-data-[over=true]/header:hover:text-white",
              )}
            >
              {item.label}
              {item.badge ? <span className="board text-[0.55rem] text-ink-faint group-data-[over=true]/header:text-white/60">{item.badge}</span> : null}
              {active ? <span className="sr-only">(current)</span> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Small-screen menu: a disclosure panel under the header, closed on navigation and Escape. */
export function MobileMenu({ items, footer }: { items: NavItem[]; footer?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const id = useId();

  // Close when the route changes.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex size-10 items-center justify-center rounded-md text-ink hover:bg-mist group-data-[over=true]/header:text-white group-data-[over=true]/header:hover:bg-white/10"
      >
        {open ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
        <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
      </button>
      <div id={id} hidden={!open} className="absolute inset-x-0 top-full border-b border-line bg-canvas shadow-soft">
        <nav aria-label="Mobile" className="mx-auto max-w-6xl px-5 py-3 sm:px-8">
          <ul className="divide-y divide-line">
            {items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive(pathname, item.href) ? "page" : undefined}
                  className="flex items-center justify-between py-3 text-base text-ink aria-[current=page]:font-semibold aria-[current=page]:text-brand-deep"
                >
                  {item.label}
                  {item.badge ? <span className="board text-ink-faint">{item.badge}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
          {footer ? <div className="border-t border-line pt-3 pb-1">{footer}</div> : null}
        </nav>
      </div>
    </div>
  );
}
