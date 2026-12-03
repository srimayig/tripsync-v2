"use client";

import { useState, useTransition } from "react";
import { respondToProposalAction } from "@/app/trips/[tripId]/(hq)/decisions/actions";
import { Button } from "@/components/ui/button";
import { Alert, inputClasses } from "@/components/ui/form";
import type { ActionState } from "./action-button";

/** Approve, ask for changes, or reject a proposal, with an optional note. */
export function RespondToProposal({
  tripId,
  proposalId,
  current,
  blocked,
}: {
  tripId: string;
  proposalId: string;
  current: "approve" | "reject" | "request_changes" | null;
  /** A firm-constraint conflict: approving is allowed, but it can't be applied. */
  blocked: boolean;
}) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<ActionState>({});
  const [note, setNote] = useState("");
  const send = (response: "approve" | "reject" | "request_changes") =>
    start(async () => setState(await respondToProposalAction(tripId, proposalId, response, note)));

  return (
    <div className="flex flex-col gap-3">
      <label className="text-sm">
        <span className="sr-only">Note (optional)</span>
        <input
          className={`${inputClasses} py-2 text-sm`}
          placeholder="Add a note (optional)"
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending || current === "approve"} onClick={() => send("approve")}>
          {current === "approve" ? "You approved" : blocked ? "Approve anyway" : "Approve"}
        </Button>
        <Button variant="secondary" disabled={pending || current === "request_changes"} onClick={() => send("request_changes")}>
          Ask for changes
        </Button>
        <Button variant="ghost" disabled={pending} onClick={() => send("reject")}>
          Keep the current plan
        </Button>
      </div>
      {blocked ? (
        <p className="text-xs text-ink-muted">Even with everyone’s approval, this can’t be applied while it conflicts with a firm constraint.</p>
      ) : null}
      {!pending && state.error ? <Alert>{state.error}</Alert> : null}
      {!pending && state.notice ? <Alert tone="info">{state.notice}</Alert> : null}
    </div>
  );
}
