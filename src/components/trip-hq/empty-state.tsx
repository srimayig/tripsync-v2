import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * An honest placeholder for a Trip HQ section that isn't live yet: says what
 * will appear here and what unlocks it, without inventing any content.
 */
export function EmptyState({
  icon: Icon,
  title,
  body,
  unlocks,
  action,
}: {
  icon: LucideIcon;
  title: string;
  body: ReactNode;
  unlocks: string[];
  action?: { href: string; label: string };
}) {
  return (
    <div className="grid gap-10 rounded-[1.75rem] border border-line bg-white/40 p-8 sm:p-12 lg:grid-cols-[1.2fr_1fr]">
      <div>
        <span className="grid size-12 place-items-center rounded-2xl bg-forest-soft text-forest">
          <Icon aria-hidden="true" className="size-6" />
        </span>
        <h2 className="mt-5 font-display text-3xl font-medium tracking-tight text-balance">{title}</h2>
        <div className="mt-3 max-w-lg leading-relaxed text-ink-muted">{body}</div>
        {action ? (
          <Link
            href={action.href}
            className="mt-6 inline-flex items-center gap-2 font-medium text-forest underline underline-offset-4"
          >
            {action.label} <span aria-hidden="true">→</span>
          </Link>
        ) : null}
      </div>
      <div>
        <p className="text-xs font-semibold tracking-[0.14em] text-ink-faint uppercase">What will live here</p>
        <ul className="mt-4 flex flex-col gap-3">
          {unlocks.map((item) => (
            <li key={item} className="flex items-start gap-3 text-ink-muted">
              <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-terracotta" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
