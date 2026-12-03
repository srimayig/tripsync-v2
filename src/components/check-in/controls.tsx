"use client";

import { Check, Minus, Plus, type LucideIcon } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Selection controls for the check-in. Each one is a real radio or checkbox
 * input (visually hidden) inside a label, so keyboard navigation, focus and
 * screen readers behave like native form controls.
 */

export function Question({
  legend,
  hint,
  error,
  children,
  className,
}: {
  legend: ReactNode;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <fieldset className={cn("min-w-0", className)}>
      <legend className="text-base font-semibold text-ink">{legend}</legend>
      {hint ? <p className="mt-1 text-sm text-ink-muted">{hint}</p> : null}
      <div className="mt-4">{children}</div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-terracotta-ink">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

type ChoiceProps = {
  type: "radio" | "checkbox";
  name: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  hint?: string;
  icon?: LucideIcon;
  disabled?: boolean;
};

export function ChoiceCard({ type, name, checked, onChange, label, hint, icon: Icon, disabled }: ChoiceProps) {
  return (
    <label
      className={cn(
        "group relative flex cursor-pointer items-start gap-3 rounded-2xl border bg-white/60 p-4 transition-all duration-200 ease-out-soft",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest",
        checked
          ? "border-forest bg-forest-soft/60 shadow-soft"
          : "border-line hover:border-ink/25 hover:bg-white motion-safe:hover:-translate-y-0.5",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      <input
        type={type}
        name={name}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="sr-only"
      />
      {Icon ? (
        <span
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-xl transition-colors",
            checked ? "bg-forest text-ivory" : "bg-sand text-forest",
          )}
        >
          <Icon aria-hidden="true" className="size-5" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-ink">{label}</span>
        {hint ? <span className="mt-0.5 block text-sm text-ink-muted">{hint}</span> : null}
      </span>
      <SelectedMark checked={checked} />
    </label>
  );
}

export function ImageChoice({
  type,
  name,
  checked,
  onChange,
  label,
  image,
}: Omit<ChoiceProps, "icon" | "hint"> & { image: { src: string; alt: string } }) {
  return (
    <label
      className={cn(
        "group relative block aspect-[4/5] cursor-pointer overflow-hidden rounded-2xl transition-all duration-300 ease-out-soft sm:aspect-[3/4]",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest",
        checked ? "ring-3 ring-forest ring-offset-2 ring-offset-ivory" : "motion-safe:hover:-translate-y-1",
      )}
    >
      <input type={type} name={name} checked={checked} onChange={onChange} className="sr-only" />
      <Image
        src={image.src}
        alt=""
        fill
        sizes="(min-width: 768px) 200px, 45vw"
        className={cn(
          "object-cover transition-transform duration-700 ease-out-soft",
          checked ? "scale-105" : "motion-safe:group-hover:scale-105",
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/10 to-transparent transition-opacity",
          checked && "from-forest-deep/85",
        )}
      />
      <span className="absolute right-3 bottom-3 left-3 font-display text-lg leading-tight font-medium text-ivory">
        {label}
      </span>
      <span className="absolute top-3 right-3">
        <SelectedMark checked={checked} inverse />
      </span>
    </label>
  );
}

function SelectedMark({ checked, inverse }: { checked: boolean; inverse?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-full border-2 transition-all duration-200",
        checked
          ? "scale-100 border-forest bg-forest text-ivory"
          : inverse
            ? "scale-90 border-ivory/80 bg-ink/20"
            : "scale-90 border-line bg-white",
      )}
    >
      {checked ? <Check className="size-3.5" strokeWidth={3} /> : null}
    </span>
  );
}

export function Chip({
  type = "checkbox",
  name,
  checked,
  onChange,
  label,
  icon: Icon,
  disabled,
}: Omit<ChoiceProps, "hint" | "type"> & { type?: "radio" | "checkbox" }) {
  return (
    <label
      className={cn(
        "inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-all duration-200",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest",
        checked
          ? "border-forest bg-forest text-ivory"
          : "border-line bg-white/60 text-ink hover:border-ink/30 hover:bg-white",
        disabled && "pointer-events-none opacity-45",
      )}
    >
      <input
        type={type}
        name={name}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="sr-only"
      />
      {Icon ? <Icon aria-hidden="true" className="size-4" /> : null}
      {label}
    </label>
  );
}

export function Segmented<T extends string | number>({
  name,
  value,
  onChange,
  options,
  fullWidth = false,
}: {
  name: string;
  value: T | null;
  onChange: (value: T) => void;
  options: readonly { id: T; label: string }[];
  /** Equal-width columns that never wrap mid-control (good for this-or-that). */
  fullWidth?: boolean;
}) {
  return (
    <div
      className={cn("gap-1 rounded-2xl bg-sand p-1", fullWidth ? "grid w-full" : "inline-flex flex-wrap")}
      style={fullWidth ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` } : undefined}
    >
      {options.map((o) => (
        <label
          key={String(o.id)}
          className={cn(
            "cursor-pointer rounded-xl px-3 py-2.5 text-center text-sm font-medium transition-all duration-200 sm:px-4",
            "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-forest",
            value === o.id ? "bg-white text-ink shadow-soft" : "text-ink-muted hover:text-ink",
          )}
        >
          <input
            type="radio"
            name={name}
            checked={value === o.id}
            onChange={() => onChange(o.id)}
            className="sr-only"
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function Stepper({
  id,
  value,
  onChange,
  min,
  max,
  unit,
}: {
  id: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  unit: (n: number) => string;
}) {
  const button =
    "grid size-11 place-items-center rounded-full border border-line bg-white text-ink transition-colors hover:border-ink/30 disabled:opacity-40";
  return (
    <div className="inline-flex items-center gap-4">
      <button
        type="button"
        className={button}
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label="Decrease"
        aria-controls={id}
      >
        <Minus aria-hidden="true" className="size-4" />
      </button>
      <output id={id} aria-live="polite" className="min-w-24 text-center">
        <span className="font-display text-3xl font-medium text-ink">{value}</span>{" "}
        <span className="text-ink-muted">{unit(value)}</span>
      </output>
      <button
        type="button"
        className={button}
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label="Increase"
        aria-controls={id}
      >
        <Plus aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

export function toggle<T>(list: readonly T[], item: T, max = Infinity): T[] {
  if (list.includes(item)) return list.filter((x) => x !== item);
  if (list.length >= max) return [...list];
  return [...list, item];
}
