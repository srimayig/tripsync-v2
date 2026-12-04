"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Modal dialog on the native <dialog> element: focus is trapped and
 * restored, Escape closes, and the rest of the page is inert. "drawer"
 * slides in from the right on wide screens and fills the screen on phones.
 */
export function Dialog({
  open,
  onClose,
  label,
  variant = "center",
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  variant?: "center" | "drawer" | "fullscreen";
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // A click on the backdrop lands on the <dialog> itself.
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className={cn(
        "m-0 max-h-none max-w-none bg-transparent p-0 backdrop:bg-midnight/70 backdrop:backdrop-blur-sm open:flex",
        variant === "center" && "inset-0 m-auto max-h-[90dvh] w-[min(42rem,calc(100vw-2rem))]",
        variant === "drawer" && "inset-y-0 right-0 left-auto h-dvh w-full sm:w-[min(36rem,100vw)]",
        variant === "fullscreen" && "inset-0 h-dvh w-screen",
        className,
      )}
    >
      {open ? children : null}
    </dialog>
  );
}

export function DialogClose({ onClose, className, label = "Close" }: { onClose: () => void; className?: string; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClose}
      className={cn("inline-flex size-10 items-center justify-center rounded-full bg-paper/90 text-ink shadow-soft hover:bg-white", className)}
    >
      <X aria-hidden="true" className="size-5" />
      <span className="sr-only">{label}</span>
    </button>
  );
}
