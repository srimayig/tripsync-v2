"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/form";

export type ActionState = { error?: string; notice?: string; done?: boolean };

/**
 * Runs one bound server action on click. Disabled while it runs, so a double
 * click can't submit twice (the database also rejects duplicates). An
 * optional confirmation step guards costly or irreversible actions.
 */
export function ActionButton({
  action,
  children,
  pending: pendingLabel,
  variant = "secondary",
  confirm,
  size,
}: {
  action: () => Promise<ActionState>;
  children: ReactNode;
  pending?: string;
  variant?: "primary" | "secondary" | "ghost";
  confirm?: { title: string; body: string; yes: string };
  size?: "md" | "lg";
}) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<ActionState>({});
  const [asking, setAsking] = useState(false);
  const run = () =>
    start(async () => {
      setAsking(false);
      setState(await action());
    });

  return (
    <div className="flex flex-col gap-2">
      {asking ? (
        <div className="rounded-2xl border border-amber/40 bg-amber-soft/60 p-4 text-sm">
          <p className="font-medium text-ink">{confirm?.title}</p>
          <p className="mt-1 text-ink-muted">{confirm?.body}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={run} disabled={pending}>
              {confirm?.yes}
            </Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button variant={variant} size={size} disabled={pending} onClick={() => (confirm ? setAsking(true) : run())}>
            {pending ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : null}
            {pending && pendingLabel ? pendingLabel : children}
          </Button>
        </div>
      )}
      {!pending && state.error ? <Alert>{state.error}</Alert> : null}
      {!pending && state.notice ? <Alert tone="info">{state.notice}</Alert> : null}
    </div>
  );
}
