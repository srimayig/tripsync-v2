import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Container({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-6xl px-5 sm:px-8", className)} {...props} />;
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("board font-semibold text-brand", className)}>
      {children}
    </p>
  );
}

/** Status tones. Prefer text + icon over color alone for meaning. */
export type Tone = "neutral" | "brand" | "success" | "info" | "warning" | "danger";

const tones: Record<Tone, string> = {
  neutral: "bg-mist text-ink-muted",
  brand: "bg-brand-soft text-brand-deep",
  success: "bg-success-soft text-success",
  info: "bg-sky-soft text-sky-ink",
  warning: "bg-amber-soft text-amber-ink",
  danger: "bg-coral-soft text-coral-ink",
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
        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Marks illustrative or sample content. Use wherever sample data appears. */
export function SampleLabel({ children = "Sample", className }: { children?: ReactNode; className?: string }) {
  return <span className={cn("board inline-flex items-center rounded-sm bg-peach px-1.5 py-0.5 text-ink", className)}>{children}</span>;
}
