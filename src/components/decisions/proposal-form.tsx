"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { createProposalAction } from "@/app/trips/[tripId]/(hq)/decisions/actions";
import { Button } from "@/components/ui/button";
import { Alert, Field, TextInput, inputClasses } from "@/components/ui/form";
import { STAY_TYPES, TRANSPORT_MODES } from "@/domain/checkin/options";
import { ITINERARY_KINDS, ITINERARY_SLOTS } from "@/domain/planning/ai-schemas";
import { COST_CATEGORIES, COST_CATEGORY_LABEL, type CostCategory } from "@/domain/planning/costs";
import type { Change, ChangeOp, ItemInput, PlanState } from "@/domain/proposals/change";

export type FormMode = "replace" | "add" | "remove" | "cost";

const MODE_LABEL: Record<FormMode, string> = {
  replace: "Replace something",
  add: "Add something",
  remove: "Remove something",
  cost: "Adjust a cost estimate",
};
const KIND_LABEL: Record<(typeof ITINERARY_KINDS)[number], string> = {
  activity: "Activity",
  meal: "Meal",
  travel: "Travel",
  stay: "Stay",
  free_time: "Free time",
};
const SLOT_LABEL: Record<(typeof ITINERARY_SLOTS)[number], string> = {
  travel: "Travel",
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
  overnight: "Overnight",
};
const MODE_KIND = { replace: "replace_item", add: "add_item", remove: "remove_item", cost: "adjust_cost" } as const;

const selectClasses = `${inputClasses} pr-8`;

/**
 * A structured change proposal. Everything is chosen from the current plan
 * or typed into bounded fields; the server re-validates it, applies it to
 * a copy of the plan and checks it against everyone's constraints.
 */
export function ProposalForm({
  tripId,
  itineraryId,
  plan,
  initial,
  inspiration,
}: {
  tripId: string;
  itineraryId: string;
  plan: PlanState;
  initial: { mode: FormMode; day: number | null; position: number | null; cost: string | null };
  inspiration: { id: string; title: string; note: string | null } | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // One key per form: a double submit creates one proposal, not two.
  const [clientKey] = useState(() => crypto.randomUUID());

  const [mode, setMode] = useState<FormMode>(initial.mode);
  const itemKey = (d: number, p: number) => `${d}:${p}`;
  const firstItem = plan.items[0];
  const [target, setTarget] = useState(
    initial.day && initial.position ? itemKey(initial.day, initial.position) : firstItem ? itemKey(firstItem.day, firstItem.position) : "",
  );
  const existing = plan.items.find((i) => itemKey(i.day, i.position) === target);
  const [day, setDay] = useState(initial.day ?? plan.days[0]?.day ?? 1);

  const [item, setItem] = useState<ItemInput>({
    slot: existing?.slot ?? "afternoon",
    kind: existing?.kind ?? "activity",
    title: inspiration?.title ?? "",
    details: inspiration?.note?.slice(0, 400) ?? "",
    durationMinutes: null,
    transportMode: null,
    oneWayHours: null,
    stayType: null,
  });
  const [title, setTitle] = useState(inspiration ? `Add: ${inspiration.title}`.slice(0, 120) : "");
  const [reason, setReason] = useState("");

  // Optional cost change alongside an item change (required for "cost").
  const costKey = (c: { category: string; label: string }) => `${c.category}:${c.label}`;
  const [withCost, setWithCost] = useState(initial.mode === "cost");
  const [costTarget, setCostTarget] = useState(initial.cost ?? "new");
  const replacing = plan.costs.find((c) => costKey(c) === costTarget);
  const [costCategory, setCostCategory] = useState<CostCategory>(replacing?.category ?? "activities");
  const [costLabel, setCostLabel] = useState(replacing?.label ?? "");
  const [allocation, setAllocation] = useState<"per_person" | "shared">(replacing?.allocation ?? "per_person");
  const [amount, setAmount] = useState(replacing?.amountCents != null ? String(Math.round(replacing.amountCents / 100)) : "");
  const [removeCost, setRemoveCost] = useState(false);

  const selectCost = (key: string) => {
    setCostTarget(key);
    const c = plan.costs.find((x) => costKey(x) === key);
    if (c) {
      setCostCategory(c.category);
      setCostLabel(c.label);
      setAllocation(c.allocation);
      setAmount(c.amountCents != null ? String(Math.round(c.amountCents / 100)) : "");
    } else {
      setCostLabel("");
      setAmount("");
    }
  };

  const selectItem = (key: string) => {
    setTarget(key);
    const i = plan.items.find((x) => itemKey(x.day, x.position) === key);
    if (i) setItem((s) => ({ ...s, slot: i.slot, kind: i.kind }));
  };

  const change = useMemo((): { change: Change } | { error: string } => {
    const ops: ChangeOp[] = [];
    const cleanItem = (): ItemInput => ({
      ...item,
      title: item.title.trim(),
      details: item.details.trim(),
      transportMode: item.kind === "travel" ? item.transportMode : null,
      oneWayHours: item.kind === "travel" ? item.oneWayHours : null,
      stayType: item.kind === "stay" ? item.stayType : null,
    });
    if (mode !== "cost") {
      if (mode !== "add" && !existing) return { error: "Choose an item from the plan." };
      if (mode !== "remove" && !item.title.trim()) return { error: "Say what it should be." };
      if (mode === "replace") ops.push({ op: "replace_item", day: existing!.day, position: existing!.position, item: cleanItem() });
      if (mode === "add") ops.push({ op: "add_item", day, item: cleanItem() });
      if (mode === "remove") ops.push({ op: "remove_item", day: existing!.day, position: existing!.position });
    }
    if (withCost || mode === "cost") {
      if (removeCost && replacing) {
        ops.push({ op: "remove_cost", target: { category: replacing.category, label: replacing.label } });
      } else {
        if (!costLabel.trim()) return { error: "Name the cost line." };
        const dollars = amount.trim() === "" ? null : Number(amount);
        if (dollars !== null && (!Number.isFinite(dollars) || dollars < 0 || dollars > 100_000)) return { error: "Enter an amount in dollars, or leave it empty if unknown." };
        ops.push({
          op: "set_cost",
          replaces: replacing ? { category: replacing.category, label: replacing.label } : null,
          line: { category: costCategory, label: costLabel.trim(), allocation, amountCents: dollars === null ? null : Math.round(dollars * 100) },
        });
      }
    }
    return { change: { ops } };
  }, [mode, existing, item, day, withCost, removeCost, replacing, costLabel, amount, costCategory, allocation]);

  const submit = () => {
    setError(null);
    if ("error" in change) return setError(change.error);
    if (!title.trim()) return setError("Give the proposal a short title.");
    start(async () => {
      const result = await createProposalAction({
        tripId,
        itineraryId,
        kind: MODE_KIND[mode],
        title: title.trim(),
        reason: reason.trim(),
        change: change.change,
        clientKey,
        inspirationId: inspiration?.id ?? null,
      });
      if (result.error) setError(result.error);
      else router.push(`/trips/${tripId}/decisions`);
    });
  };

  const itemLabel = (i: PlanState["items"][number]) => `Day ${i.day} · ${SLOT_LABEL[i.slot]} · ${i.title}`;

  return (
    <div className="flex flex-col gap-8 rounded-[1.5rem] border border-line bg-white/50 p-6 shadow-soft sm:p-8">
      <fieldset>
        <legend className="text-sm font-medium text-ink">What kind of change?</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {(Object.keys(MODE_LABEL) as FormMode[]).map((m) => (
            <label key={m} className={`cursor-pointer rounded-full border px-4 py-2 text-sm ${mode === m ? "border-forest bg-forest text-ivory" : "border-line text-ink"}`}>
              <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
              {MODE_LABEL[m]}
            </label>
          ))}
        </div>
      </fieldset>

      {mode === "replace" || mode === "remove" ? (
        <Field id="target" label={mode === "replace" ? "Replace" : "Remove"}>
          <select id="target" className={selectClasses} value={target} onChange={(e) => selectItem(e.target.value)}>
            {plan.items.map((i) => (
              <option key={itemKey(i.day, i.position)} value={itemKey(i.day, i.position)}>
                {itemLabel(i)}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      {mode === "add" ? (
        <Field id="day" label="Day">
          <select id="day" className={selectClasses} value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {plan.days.map((d) => (
              <option key={d.day} value={d.day}>
                Day {d.day}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      {mode === "replace" || mode === "add" ? (
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 text-sm font-medium text-ink">{mode === "replace" ? "With" : "What"}</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="kind" label="Type">
              <select id="kind" className={selectClasses} value={item.kind} onChange={(e) => setItem({ ...item, kind: e.target.value as ItemInput["kind"] })}>
                {ITINERARY_KINDS.map((k) => (
                  <option key={k} value={k}>{KIND_LABEL[k]}</option>
                ))}
              </select>
            </Field>
            <Field id="slot" label="When">
              <select id="slot" className={selectClasses} value={item.slot} onChange={(e) => setItem({ ...item, slot: e.target.value as ItemInput["slot"] })}>
                {ITINERARY_SLOTS.map((s) => (
                  <option key={s} value={s}>{SLOT_LABEL[s]}</option>
                ))}
              </select>
            </Field>
            <Field id="duration" label="Hours (optional)">
              <TextInput
                id="duration"
                type="number"
                min={0}
                max={12}
                step={0.5}
                value={item.durationMinutes === null ? "" : item.durationMinutes / 60}
                onChange={(e) => setItem({ ...item, durationMinutes: e.target.value === "" ? null : Math.round(Number(e.target.value) * 60) })}
              />
            </Field>
          </div>
          <Field id="item-title" label="Name">
            <TextInput id="item-title" maxLength={120} value={item.title} onChange={(e) => setItem({ ...item, title: e.target.value })} placeholder="Kayak the estuary" />
          </Field>
          <Field id="details" label="Details (optional)">
            <textarea id="details" rows={2} maxLength={400} className={inputClasses} value={item.details} onChange={(e) => setItem({ ...item, details: e.target.value })} />
          </Field>
          {item.kind === "travel" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="mode" label="How">
                <select id="mode" className={selectClasses} value={item.transportMode ?? ""} onChange={(e) => setItem({ ...item, transportMode: (e.target.value || null) as ItemInput["transportMode"] })}>
                  <option value="">Not sure</option>
                  {TRANSPORT_MODES.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </Field>
              <Field id="hours" label="One-way hours (optional)">
                <TextInput id="hours" type="number" min={0} max={24} step={0.5} value={item.oneWayHours ?? ""} onChange={(e) => setItem({ ...item, oneWayHours: e.target.value === "" ? null : Number(e.target.value) })} />
              </Field>
            </div>
          ) : null}
          {item.kind === "stay" ? (
            <Field id="stay" label="Type of stay">
              <select id="stay" className={selectClasses} value={item.stayType ?? ""} onChange={(e) => setItem({ ...item, stayType: (e.target.value || null) as ItemInput["stayType"] })}>
                <option value="">Not sure</option>
                {STAY_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </Field>
          ) : null}
        </fieldset>
      ) : null}

      <fieldset className="flex flex-col gap-4 border-t border-line pt-6">
        {mode !== "cost" ? (
          <label className="flex items-center gap-3 text-sm font-medium text-ink">
            <input type="checkbox" checked={withCost} onChange={(e) => setWithCost(e.target.checked)} className="size-4 accent-forest" />
            This changes a cost estimate
          </label>
        ) : (
          <legend className="text-sm font-medium text-ink">Cost estimate</legend>
        )}
        {withCost || mode === "cost" ? (
          <>
            <Field id="cost-target" label="Which cost">
              <select id="cost-target" className={selectClasses} value={costTarget} onChange={(e) => selectCost(e.target.value)}>
                <option value="new">A new cost line</option>
                {plan.costs.map((c) => (
                  <option key={costKey(c)} value={costKey(c)}>
                    {COST_CATEGORY_LABEL[c.category]} · {c.label}
                  </option>
                ))}
              </select>
            </Field>
            {replacing ? (
              <label className="flex items-center gap-3 text-sm text-ink">
                <input type="checkbox" checked={removeCost} onChange={(e) => setRemoveCost(e.target.checked)} className="size-4 accent-forest" />
                Remove this cost line instead
              </label>
            ) : null}
            {!removeCost || !replacing ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="cost-category" label="Category">
                  <select id="cost-category" className={selectClasses} value={costCategory} onChange={(e) => setCostCategory(e.target.value as CostCategory)}>
                    {COST_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{COST_CATEGORY_LABEL[c]}</option>
                    ))}
                  </select>
                </Field>
                <Field id="cost-label" label="Label">
                  <TextInput id="cost-label" maxLength={120} value={costLabel} onChange={(e) => setCostLabel(e.target.value)} />
                </Field>
                <Field id="amount" label="Your estimate in dollars" hint="Leave empty if nobody knows yet. It’s marked as an estimate, never as confirmed.">
                  <TextInput id="amount" type="number" min={0} step={1} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} aria-describedby="amount-hint" />
                </Field>
                <Field id="allocation" label="Is that">
                  <select id="allocation" className={selectClasses} value={allocation} onChange={(e) => setAllocation(e.target.value as "per_person" | "shared")}>
                    <option value="per_person">Per person</option>
                    <option value="shared">For the whole group (split evenly)</option>
                  </select>
                </Field>
              </div>
            ) : null}
          </>
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-4 border-t border-line pt-6">
        <Field id="proposal-title" label="Proposal title">
          <TextInput id="proposal-title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Swap the hike for kayaking" />
        </Field>
        <Field id="reason" label="Why? (optional)" hint="Everyone on the trip sees this.">
          <textarea id="reason" rows={2} maxLength={500} className={inputClasses} value={reason} onChange={(e) => setReason(e.target.value)} aria-describedby="reason-hint" />
        </Field>
      </fieldset>

      {inspiration ? <p className="text-xs text-ink-faint">From the inspiration board. TripSync didn’t open or analyze the linked content.</p> : null}
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={submit} disabled={pending}>
          {pending ? "Checking and proposing…" : "Propose to the group"}
        </Button>
        <p className="text-sm text-ink-muted">Nothing changes until every traveler approves it.</p>
      </div>
    </div>
  );
}
