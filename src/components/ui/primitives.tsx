import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Container({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-6xl px-5 sm:px-8", className)} {...props} />;
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("text-xs font-semibold tracking-[0.18em] text-forest uppercase", className)}>
      {children}
    </p>
  );
}

type Tone = "neutral" | "forest" | "ocean" | "terracotta" | "sun";

const tones: Record<Tone, string> = {
  neutral: "bg-sand text-ink-muted",
  forest: "bg-forest-soft text-forest-deep",
  ocean: "bg-ocean-soft text-ocean",
  terracotta: "bg-terracotta-soft text-terracotta-ink",
  sun: "bg-sun-soft text-ink",
};

export function Pill({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
