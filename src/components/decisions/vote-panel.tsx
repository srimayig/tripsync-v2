import { Vote } from "lucide-react";
import { castVoteAction, closeVoteAction, developOptionAction, openVoteAction } from "@/app/trips/[tripId]/(hq)/decisions/actions";
import { Pill } from "@/components/ui/primitives";
import { DECISION_POLICY, describeOutcome, outcomeOf } from "@/domain/decisions/voting";
import type { DestinationVote } from "@/server/collaboration/queries";
import type { RosterEntry } from "@/server/trips";
import { ActionButton } from "./action-button";

/**
 * The group's destination vote on the current getaway options. Shows who
 * has responded and who hasn't (never who chose what), the live standing,
 * and the policy. Votes are cast from each option card (VoteOnOption).
 */
export function VotePanel({
  tripId,
  setId,
  vote,
  roster,
  isOrganizer,
  titles,
}: {
  tripId: string;
  setId: string;
  vote: DestinationVote | null;
  roster: RosterEntry[];
  isOrganizer: boolean;
  titles: Record<string, string>;
}) {
  const title = (id: string) => titles[id] ?? "an earlier option";
  const current = vote && vote.isCurrent && vote.status !== "superseded" ? vote : null;

  return (
    <section aria-labelledby="vote-heading" className="rounded-[1.5rem] border border-line bg-white/50 p-6 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Vote aria-hidden="true" className="size-5 text-forest" />
          <h3 id="vote-heading" className="font-display text-2xl font-medium">
            Group vote
          </h3>
          {current ? (
            <Pill tone={current.status === "open" ? "sun" : "forest"}>{current.status === "open" ? "Open" : "Closed"}</Pill>
          ) : (
            <Pill>Not started</Pill>
          )}
        </div>
        {!current && isOrganizer ? (
          <ActionButton action={openVoteAction.bind(null, tripId, setId)} variant="primary" pending="Opening…">
            Open a group vote
          </ActionButton>
        ) : null}
      </div>

      {!current ? (
        <p className="mt-3 text-sm text-ink-muted">
          {vote && !vote.isCurrent ? "These options replaced the ones voted on earlier, so that vote no longer counts. " : ""}
          {isOrganizer
            ? "Open a vote so everyone can choose. You’ll develop the option the group prefers."
            : "The organizer hasn’t opened a vote on these options yet."}
        </p>
      ) : (
        <VoteStatus tripId={tripId} vote={current} roster={roster} isOrganizer={isOrganizer} title={title} />
      )}

      <details className="mt-5 text-sm">
        <summary className="cursor-pointer text-ink-muted">How the group decides</summary>
        <ul className="mt-2 list-disc pl-5 text-ink-muted">
          {DECISION_POLICY.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function VoteStatus({
  tripId,
  vote,
  roster,
  isOrganizer,
  title,
}: {
  tripId: string;
  vote: DestinationVote;
  roster: RosterEntry[];
  isOrganizer: boolean;
  title: (id: string) => string;
}) {
  const open = vote.status === "open";
  const outcome = !open && vote.outcome ? vote.outcome : outcomeOf(vote.tally);
  const pending = roster.filter((r) => !vote.tally.responders.includes(r.userId));
  return (
    <div className="mt-4 flex flex-col gap-4">
      <p className="text-ink">
        <span className="font-medium">
          {vote.tally.responded} of {vote.tally.eligible} travelers have responded.
        </span>{" "}
        {describeOutcome(outcome, title, !open)}
        {vote.tally.abstained > 0 ? ` ${vote.tally.abstained} abstained.` : ""}
      </p>
      <ul className="flex flex-wrap gap-2" aria-label="Who has responded">
        {roster.map((r) => {
          const done = vote.tally.responders.includes(r.userId);
          return (
            <li key={r.userId}>
              <Pill tone={done ? "forest" : "neutral"}>
                {r.isMe ? "You" : r.displayName}: {done ? "Voted" : "Waiting"}
              </Pill>
            </li>
          );
        })}
      </ul>
      {open ? (
        <div className="flex flex-wrap items-center gap-3">
          {vote.myVote === undefined ? (
            <p className="text-sm text-ink-muted">Choose an option below, or abstain.</p>
          ) : (
            <p className="text-sm text-ink-muted">
              {vote.myVote === null ? "You abstained." : `You voted for ${title(vote.myVote)}.`} You can change your vote until it closes.
            </p>
          )}
          {vote.myVote !== null ? (
            <ActionButton action={castVoteAction.bind(null, tripId, vote.id, null)} variant="ghost" pending="Saving…">
              Abstain
            </ActionButton>
          ) : null}
          {isOrganizer ? (
            <ActionButton
              action={closeVoteAction.bind(null, tripId, vote.id)}
              pending="Closing…"
              confirm={{
                title: "Close the vote?",
                body:
                  pending.length > 0
                    ? `${pending.length} ${pending.length === 1 ? "traveler hasn’t" : "travelers haven’t"} voted. Not voting isn’t counted as a yes, and votes can’t be changed after closing.`
                    : "Everyone has responded. Votes can’t be changed after closing.",
                yes: "Close the vote",
              }}
            >
              Close the vote
            </ActionButton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Vote controls on an option card, and the organizer's "develop" step after the vote. */
export function VoteOnOption({
  tripId,
  optionId,
  vote,
  isOrganizer,
  selected,
}: {
  tripId: string;
  optionId: string;
  vote: DestinationVote | null;
  isOrganizer: boolean;
  selected: boolean;
}) {
  const current = vote && vote.isCurrent && vote.status !== "superseded" ? vote : null;
  if (!current) return null;
  const votes = current.tally.counts[optionId] ?? 0;
  if (current.status === "open") {
    const mine = current.myVote === optionId;
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-ink-muted">
          {votes} {votes === 1 ? "vote" : "votes"} so far
        </p>
        {mine ? (
          <Pill tone="forest">Your vote</Pill>
        ) : (
          <ActionButton action={castVoteAction.bind(null, tripId, current.id, optionId)} variant="primary" pending="Voting…">
            Vote for this
          </ActionButton>
        )}
      </div>
    );
  }
  const leaders = current.outcome?.leaders ?? [];
  const leading = leaders.includes(optionId);
  // Developed after this vote (an earlier, pre-vote choice doesn't count).
  const developed = selected && current.developedOptionId === optionId;
  const canDevelop = isOrganizer && !developed && current.developedOptionId === null && (leading || leaders.length === 0);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-ink-muted">
        {votes} {votes === 1 ? "vote" : "votes"}
        {leading ? (leaders.length > 1 ? " · tied for most" : " · most votes") : ""}
      </p>
      {developed ? <Pill tone="forest">Being developed · the group’s choice</Pill> : null}
      {canDevelop ? (
        <ActionButton action={developOptionAction.bind(null, tripId, optionId)} variant="primary" pending="Selecting…">
          {leaders.length > 1 ? "Break the tie: develop this" : "Develop this option"}
        </ActionButton>
      ) : null}
    </div>
  );
}
