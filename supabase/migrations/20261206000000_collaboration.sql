-- Milestone 4: collaborative decisions and continuous group reconciliation.
--
--   * destination_decisions / destination_votes — the group votes on getaway
--     options; one active vote per member per decision; ballots are secret
--     (members see counts and who has responded, not who chose what).
--   * plan_approvals — every member explicitly approves the current
--     itinerary version (silence is never approval). Approval goes through
--     the server, which refuses it while the plan breaks a firm constraint;
--     a response counts only until the group's members or check-ins change.
--   * change_proposals / proposal_responses — structured changes to the
--     shared itinerary. A proposal never edits the plan; it is applied only
--     by the server's trusted role, after every current member approved,
--     against the exact itinerary version and group inputs it was checked
--     against, producing a NEW itinerary version (old versions are kept).
--   * decision_events — append-only, group-safe decision history.
--   * AI alternatives — `alternative` generations, requestable by any member,
--     saved as suggestions that a member must adopt explicitly.
--   * inspiration_items / inspiration_interest — links and ideas members
--     share. URLs are stored, never fetched.
--   * trip_tasks — booking coordination. TripSync never books anything;
--     statuses and amounts here are reported by travelers.
--
-- Conventions (see 20261203000000_trips.sql): explicit least-privilege
-- grants, RLS on every table, policies reference only the caller's own
-- trip_members row, cross-traveler logic in SECURITY DEFINER functions with
-- an empty search_path that derive the caller from auth.uid().

-- ===========================================================================
-- Helpers
-- ===========================================================================

-- Current snapshot of the group inputs, in the same form as
-- src/domain/planning/freshness.ts (member count, submitted check-ins,
-- latest submission). Used to refuse changes evaluated against stale inputs.
create function public.planning_snapshot_of(p_trip_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'member_count', (select count(*) from public.trip_members m where m.trip_id = p_trip_id),
    'submitted_count', (select count(*) from public.trip_checkins c where c.trip_id = p_trip_id and c.status = 'submitted'),
    'last_submitted_at', (select max(c.submitted_at) from public.trip_checkins c where c.trip_id = p_trip_id and c.status = 'submitted')
  );
$$;

revoke execute on function public.planning_snapshot_of(uuid) from public, anon, authenticated;
grant execute on function public.planning_snapshot_of(uuid) to service_role;

-- ===========================================================================
-- Decision history
-- ===========================================================================

create table public.decision_events (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in (
    'vote_opened', 'vote_closed', 'vote_superseded', 'option_selected',
    'proposal_created', 'proposal_adopted', 'proposal_applied', 'proposal_rejected',
    'proposal_withdrawn', 'proposal_superseded', 'plan_approved'
  )),
  subject_id uuid,
  -- Group-safe facts only (titles, counts, outcomes). Never budgets.
  detail jsonb not null default '{}'::jsonb
    check (jsonb_typeof(detail) = 'object' and pg_column_size(detail) <= 8192),
  created_at timestamptz not null default now()
);

create index decision_events_trip_idx on public.decision_events (trip_id, created_at desc);

-- ===========================================================================
-- Destination voting
-- ===========================================================================

create table public.destination_decisions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  set_id uuid not null unique references public.recommendation_sets (id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'closed', 'superseded')),
  opened_by uuid references public.profiles (id) on delete set null,
  opened_at timestamptz not null default now(),
  closed_by uuid references public.profiles (id) on delete set null,
  closed_at timestamptz,
  -- Frozen tally when closed: counts and the policy outcome, no ballots.
  outcome jsonb check (outcome is null or (jsonb_typeof(outcome) = 'object' and pg_column_size(outcome) <= 8192)),
  constraint destination_decisions_closed check ((status = 'open') = (closed_at is null))
);

create unique index destination_decisions_one_open on public.destination_decisions (trip_id) where status = 'open';

create table public.destination_votes (
  decision_id uuid not null references public.destination_decisions (id) on delete cascade,
  trip_id uuid not null,
  user_id uuid not null,
  -- Null means an explicit abstention.
  option_id uuid references public.recommendation_options (id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (decision_id, user_id),
  -- A member who leaves loses their vote.
  foreign key (trip_id, user_id) references public.trip_members (trip_id, user_id) on delete cascade
);

-- Who chose the trip's selection, and whether it followed a vote.
alter table public.trip_selections
  add column decision_id uuid references public.destination_decisions (id) on delete set null;

-- Live tally for members: counts per option and who has responded. Ballots
-- (who chose what) are never returned.
create function public.destination_tally(p_decision_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_trip_id uuid;
begin
  select d.trip_id into v_trip_id from public.destination_decisions d where d.id = p_decision_id;
  if v_trip_id is null or not exists (
    select 1 from public.trip_members m where m.trip_id = v_trip_id and m.user_id = auth.uid()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return public.destination_tally_internal(p_decision_id);
end;
$$;

-- Counts over CURRENT members only (people who left don't count; people who
-- joined count as not yet responded).
create function public.destination_tally_internal(p_decision_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with d as (select * from public.destination_decisions where id = p_decision_id),
  members as (select m.user_id from public.trip_members m join d on m.trip_id = d.trip_id),
  votes as (
    select v.user_id, v.option_id from public.destination_votes v
    join members m on m.user_id = v.user_id
    where v.decision_id = p_decision_id
  )
  select jsonb_build_object(
    'eligible', (select count(*) from members),
    'responded', (select count(*) from votes),
    'abstained', (select count(*) from votes where option_id is null),
    'responders', coalesce((select jsonb_agg(user_id) from votes), '[]'::jsonb),
    'counts', coalesce((
      select jsonb_object_agg(option_id::text, n)
      from (select option_id, count(*) as n from votes where option_id is not null group by option_id) c
    ), '{}'::jsonb)
  );
$$;

revoke execute on function public.destination_tally(uuid), public.destination_tally_internal(uuid)
  from public, anon, authenticated;
grant execute on function public.destination_tally(uuid) to authenticated;

-- Organizer opens a vote on the trip's latest, shareable recommendation set.
-- Any older open vote is superseded (its set is no longer current).
create function public.open_destination_decision(p_set_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip_id uuid;
  v_id uuid;
begin
  select s.trip_id into v_trip_id from public.recommendation_sets s where s.id = p_set_id and s.shareable;
  if v_trip_id is null or not exists (
    select 1 from public.trip_members m
    where m.trip_id = v_trip_id and m.user_id = auth.uid() and m.role = 'organizer'
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from public.trips where id = v_trip_id for update;
  if p_set_id <> (
    select s.id from public.recommendation_sets s where s.trip_id = v_trip_id order by s.created_at desc limit 1
  ) then
    raise exception 'set_not_current' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.recommendation_options o where o.set_id = p_set_id and o.verdict = 'recommended' and o.shareable
  ) then
    raise exception 'nothing_to_vote_on' using errcode = 'P0001';
  end if;
  select d.id into v_id from public.destination_decisions d where d.set_id = p_set_id;
  if v_id is not null then
    raise exception 'decision_exists' using errcode = 'P0001';
  end if;

  update public.destination_decisions
     set status = 'superseded', closed_at = now(), closed_by = auth.uid()
   where trip_id = v_trip_id and status = 'open';

  insert into public.destination_decisions (trip_id, set_id, opened_by)
  values (v_trip_id, p_set_id, auth.uid()) returning id into v_id;
  insert into public.decision_events (trip_id, actor_id, kind, subject_id)
  values (v_trip_id, auth.uid(), 'vote_opened', v_id);
  return v_id;
end;
$$;

-- A member votes for one recommended option of the decision's set, or
-- abstains (p_option_id null). Changing a vote replaces it.
create function public.cast_destination_vote(p_decision_id uuid, p_option_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d public.destination_decisions%rowtype;
begin
  select * into v_d from public.destination_decisions where id = p_decision_id;
  if not found or not exists (
    select 1 from public.trip_members m where m.trip_id = v_d.trip_id and m.user_id = auth.uid()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_d.status <> 'open' then
    raise exception 'decision_closed' using errcode = 'P0001';
  end if;
  -- Votes on a set that has been replaced would be meaningless.
  if v_d.set_id <> (
    select s.id from public.recommendation_sets s where s.trip_id = v_d.trip_id order by s.created_at desc limit 1
  ) then
    raise exception 'decision_stale' using errcode = 'P0001';
  end if;
  if p_option_id is not null and not exists (
    select 1 from public.recommendation_options o
    where o.id = p_option_id and o.set_id = v_d.set_id and o.verdict = 'recommended' and o.shareable
  ) then
    raise exception 'invalid_option' using errcode = '22023';
  end if;

  insert into public.destination_votes (decision_id, trip_id, user_id, option_id, updated_at)
  values (p_decision_id, v_d.trip_id, auth.uid(), p_option_id, now())
  on conflict (decision_id, user_id) do update set option_id = excluded.option_id, updated_at = now();
end;
$$;

-- Organizer closes the vote. The outcome follows a fixed policy over all
-- current members (silence is not a vote):
--   unanimous – every member voted for the same option
--   majority  – one option has more than half of ALL members
--   plurality – one option has the most votes, but not a majority
--   tie       – several options share the most votes (organizer breaks it)
--   no_votes  – nobody voted for an option
create function public.close_destination_decision(p_decision_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d public.destination_decisions%rowtype;
  v_tally jsonb;
  v_top integer;
  v_leaders jsonb;
  v_kind text;
  v_eligible integer;
  v_outcome jsonb;
begin
  select * into v_d from public.destination_decisions where id = p_decision_id for update;
  if not found or not exists (
    select 1 from public.trip_members m
    where m.trip_id = v_d.trip_id and m.user_id = auth.uid() and m.role = 'organizer'
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_d.status <> 'open' then
    raise exception 'decision_closed' using errcode = 'P0001';
  end if;

  v_tally := public.destination_tally_internal(p_decision_id);
  v_eligible := (v_tally ->> 'eligible')::integer;
  select coalesce(max(value::integer), 0) into v_top from jsonb_each_text(v_tally -> 'counts');
  select coalesce(jsonb_agg(key), '[]'::jsonb) into v_leaders
    from jsonb_each_text(v_tally -> 'counts') where v_top > 0 and value::integer = v_top;

  v_kind := case
    when v_top = 0 then 'no_votes'
    when jsonb_array_length(v_leaders) > 1 then 'tie'
    when v_top = v_eligible then 'unanimous'
    when v_top * 2 > v_eligible then 'majority'
    else 'plurality'
  end;
  v_outcome := (v_tally - 'responders') || jsonb_build_object('kind', v_kind, 'leaders', v_leaders, 'top', v_top);

  update public.destination_decisions
     set status = 'closed', closed_at = now(), closed_by = auth.uid(), outcome = v_outcome
   where id = p_decision_id;
  insert into public.decision_events (trip_id, actor_id, kind, subject_id, detail)
  values (v_d.trip_id, auth.uid(), 'vote_closed', p_decision_id, v_outcome);
  return v_outcome;
end;
$$;

-- Selecting an option to develop now respects the vote:
--   * not while a vote on the current set is open;
--   * after a closed vote with leaders, only a leading option (a tie is
--     broken by the organizer among the tied options);
--   * without a vote (or with no votes cast), the organizer may choose, and
--     the selection is recorded as not voted.
create or replace function public.select_trip_option(p_option_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip_id uuid;
  v_set_id uuid;
  v_verdict text;
  v_shareable boolean;
  v_title text;
  v_decision public.destination_decisions%rowtype;
  v_has_decision boolean;
  v_voted boolean;
begin
  select o.trip_id, o.set_id, o.verdict, o.shareable, o.title
    into v_trip_id, v_set_id, v_verdict, v_shareable, v_title
    from public.recommendation_options o where o.id = p_option_id;
  if v_trip_id is null or not exists (
    select 1 from public.trip_members m
    where m.trip_id = v_trip_id and m.user_id = auth.uid() and m.role = 'organizer'
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_verdict <> 'recommended' then
    raise exception 'option_not_recommended' using errcode = 'P0001';
  end if;
  if not v_shareable then
    raise exception 'option_not_shareable' using errcode = 'P0001';
  end if;

  select * into v_decision from public.destination_decisions d where d.set_id = v_set_id;
  v_has_decision := found;
  v_voted := v_has_decision and v_decision.status = 'closed';
  if v_has_decision and v_decision.status = 'open' then
    raise exception 'vote_open' using errcode = 'P0001';
  end if;
  if v_voted
     and jsonb_array_length(coalesce(v_decision.outcome -> 'leaders', '[]'::jsonb)) > 0
     and not (v_decision.outcome -> 'leaders') ? p_option_id::text then
    raise exception 'option_not_leading' using errcode = 'P0001';
  end if;

  insert into public.trip_selections (trip_id, option_id, selected_by, selected_at, decision_id)
  values (v_trip_id, p_option_id, auth.uid(), now(), case when v_voted then v_decision.id end)
  on conflict (trip_id) do update
    set option_id = excluded.option_id, selected_by = excluded.selected_by,
        selected_at = excluded.selected_at, decision_id = excluded.decision_id;
  insert into public.decision_events (trip_id, actor_id, kind, subject_id, detail)
  values (v_trip_id, auth.uid(), 'option_selected', p_option_id,
          jsonb_build_object('title', v_title, 'voted', v_voted));
end;
$$;

-- ===========================================================================
-- Itinerary versions created by applying a proposal
-- ===========================================================================

alter table public.itineraries alter column request_id drop not null;
alter table public.itineraries add column proposal_id uuid;
alter table public.itineraries
  add constraint itineraries_origin check (num_nonnulls(request_id, proposal_id) = 1);

-- ===========================================================================
-- Plan approval: every member explicitly approves an itinerary version
-- ===========================================================================

-- Group inputs as one comparable value: members, submitted check-ins and the
-- latest submission (to the millisecond). Any join, departure or check-in
-- change gives a new revision.
create function public.planning_revision_of(p_trip_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select (s ->> 'member_count') || ':' || (s ->> 'submitted_count') || ':' ||
         coalesce(floor(extract(epoch from (s ->> 'last_submitted_at')::timestamptz) * 1000)::bigint::text, '-')
  from (select public.planning_snapshot_of(p_trip_id) as s) x;
$$;

create table public.plan_approvals (
  itinerary_id uuid not null references public.itineraries (id) on delete cascade,
  trip_id uuid not null,
  user_id uuid not null,
  response text not null check (response in ('approve', 'request_changes')),
  -- The group's inputs this response was given against (planning_revision_of).
  -- A response counts only while the revision is unchanged.
  input_revision text not null check (char_length(input_revision) between 1 and 80),
  -- TripSync's deterministic assessment when the response was given:
  -- budget fit and whether costs are complete. Never "verified".
  assessment jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (itinerary_id, user_id),
  foreign key (trip_id, user_id) references public.trip_members (trip_id, user_id) on delete cascade
);

-- Approve (or ask for changes to) the trip's CURRENT itinerary version.
-- service_role only: the server first re-checks the plan against everyone's
-- current constraints (firm budgets, failed checks) and refuses approval of
-- a plan that breaks one. This function then re-checks, in one transaction,
-- that the actor is a member, the version is current and the group's inputs
-- are those the server checked against. It records the response with the
-- current revision; responses from older revisions no longer count. When
-- every member has approved at the current revision, and everyone the
-- organizer expects has joined, the plan is recorded as approved.
create function public.respond_to_plan(p_itinerary_id uuid, p_actor uuid, p_response text, p_snapshot jsonb, p_assessment jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip_id uuid;
  v_now jsonb;
  v_rev text;
  v_members integer;
  v_approved integer;
  v_expected integer;
begin
  select i.trip_id into v_trip_id from public.itineraries i where i.id = p_itinerary_id and i.shareable;
  if v_trip_id is null or p_actor is null or not exists (
    select 1 from public.trip_members m where m.trip_id = v_trip_id and m.user_id = p_actor
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_response not in ('approve', 'request_changes') then
    raise exception 'invalid_response' using errcode = '22023';
  end if;
  -- An approval must come with the server's assessment that nothing firm is broken.
  if p_response = 'approve' and coalesce((p_assessment ->> 'approvable')::boolean, false) is not true then
    raise exception 'plan_not_approvable' using errcode = 'P0001';
  end if;
  perform 1 from public.trips where id = v_trip_id for update;
  if p_itinerary_id <> (
    select i.id from public.itineraries i where i.trip_id = v_trip_id order by i.version desc limit 1
  ) then
    raise exception 'version_not_current' using errcode = 'P0001';
  end if;
  -- Same members and check-ins as when the server checked the plan.
  v_now := public.planning_snapshot_of(v_trip_id);
  if (v_now ->> 'member_count')::integer <> (p_snapshot ->> 'member_count')::integer
     or (v_now ->> 'submitted_count')::integer <> (p_snapshot ->> 'submitted_count')::integer
     or ((v_now ->> 'last_submitted_at') is null) <> ((p_snapshot ->> 'last_submitted_at') is null)
     or abs(extract(epoch from (v_now ->> 'last_submitted_at')::timestamptz)
            - extract(epoch from (p_snapshot ->> 'last_submitted_at')::timestamptz)) >= 0.001 then
    raise exception 'inputs_changed' using errcode = 'P0001';
  end if;
  v_rev := public.planning_revision_of(v_trip_id);

  insert into public.plan_approvals (itinerary_id, trip_id, user_id, response, input_revision, assessment, updated_at)
  values (p_itinerary_id, v_trip_id, p_actor, p_response, v_rev,
          jsonb_build_object('fit', p_assessment ->> 'fit', 'completeness', p_assessment ->> 'completeness'), now())
  on conflict (itinerary_id, user_id) do update
    set response = excluded.response, input_revision = excluded.input_revision,
        assessment = excluded.assessment, updated_at = now();

  select count(*) into v_members from public.trip_members m where m.trip_id = v_trip_id;
  select count(*) into v_approved from public.plan_approvals a
    join public.trip_members m on m.trip_id = a.trip_id and m.user_id = a.user_id
   where a.itinerary_id = p_itinerary_id and a.response = 'approve' and a.input_revision = v_rev;
  select coalesce(t.expected_group_size, 0) into v_expected from public.trips t where t.id = v_trip_id;

  if v_approved = v_members and v_members >= v_expected and not exists (
    select 1 from public.decision_events e
     where e.kind = 'plan_approved' and e.subject_id = p_itinerary_id and e.detail ->> 'revision' = v_rev
  ) then
    insert into public.decision_events (trip_id, actor_id, kind, subject_id, detail)
    values (v_trip_id, p_actor, 'plan_approved', p_itinerary_id,
            jsonb_build_object('version', (select version from public.itineraries where id = p_itinerary_id),
                               'members', v_members, 'revision', v_rev,
                               'fit', p_assessment ->> 'fit', 'completeness', p_assessment ->> 'completeness'));
  end if;
  return jsonb_build_object('members', v_members, 'approved', v_approved, 'expected', v_expected);
end;
$$;

-- Members: the current version's responses, each marked current or not
-- (given before the group's inputs last changed), and whether the plan is
-- approved right now. Approval means agreement, not verified feasibility.
create function public.plan_approval_state(p_itinerary_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_trip_id uuid;
  v_rev text;
  v_members integer;
  v_expected integer;
  v_responses jsonb;
  v_approved integer;
begin
  select i.trip_id into v_trip_id from public.itineraries i where i.id = p_itinerary_id and i.shareable;
  if v_trip_id is null or not exists (
    select 1 from public.trip_members m where m.trip_id = v_trip_id and m.user_id = auth.uid()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_rev := public.planning_revision_of(v_trip_id);
  select count(*) into v_members from public.trip_members m where m.trip_id = v_trip_id;
  select coalesce(t.expected_group_size, 0) into v_expected from public.trips t where t.id = v_trip_id;
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', a.user_id, 'response', a.response, 'current', a.input_revision = v_rev, 'updated_at', a.updated_at)), '[]'::jsonb),
         count(*) filter (where a.response = 'approve' and a.input_revision = v_rev)
    into v_responses, v_approved
    from public.plan_approvals a
    join public.trip_members m on m.trip_id = a.trip_id and m.user_id = a.user_id
   where a.itinerary_id = p_itinerary_id;
  return jsonb_build_object(
    'members', v_members, 'expected', v_expected, 'approved', v_approved,
    'is_current_version', p_itinerary_id = (select i.id from public.itineraries i where i.trip_id = v_trip_id order by i.version desc limit 1),
    'group_approved', v_approved = v_members and v_members >= v_expected,
    'responses', v_responses);
end;
$$;

-- ===========================================================================
-- Inspiration (before proposals, which may reference an item)
-- ===========================================================================

create table public.inspiration_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null,
  added_by uuid not null default auth.uid(),
  -- Stored as given (https only), never fetched by TripSync.
  url text not null check (url ~ '^https://[^\s]+$' and char_length(url) <= 2048),
  -- Normalized form for de-duplication (see src/domain/inspiration).
  url_key text not null check (char_length(url_key) between 1 and 2048),
  platform text not null check (platform in ('tiktok', 'instagram', 'youtube', 'web')),
  title text check (char_length(btrim(title)) between 1 and 120),
  note text check (char_length(note) <= 500),
  place text check (char_length(btrim(place)) between 1 and 120),
  -- Explicitly chosen by a member to inform AI planning.
  use_in_planning boolean not null default false,
  created_at timestamptz not null default now(),
  unique (trip_id, url_key),
  foreign key (trip_id, added_by) references public.trip_members (trip_id, user_id) on delete cascade,
  -- The platform label must match the link's host.
  constraint inspiration_platform_host check (
    (platform = 'tiktok') = (url ~* '^https://([a-z0-9-]+\.)*tiktok\.com([/?#]|$)')
    and (platform = 'instagram') = (url ~* '^https://([a-z0-9-]+\.)*instagram\.com([/?#]|$)')
    and (platform = 'youtube') = (url ~* '^https://(([a-z0-9-]+\.)*youtube\.com|youtu\.be)([/?#]|$)')
  )
);

create index inspiration_items_trip_idx on public.inspiration_items (trip_id, created_at desc);

create table public.inspiration_interest (
  item_id uuid not null references public.inspiration_items (id) on delete cascade,
  trip_id uuid not null,
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (item_id, user_id),
  foreign key (trip_id, user_id) references public.trip_members (trip_id, user_id) on delete cascade
);

-- The interest row must belong to the item's own trip.
create function public.inspiration_interest_trip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.inspiration_items i where i.id = new.item_id and i.trip_id = new.trip_id) then
    raise exception 'invalid_item' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke execute on function public.inspiration_interest_trip() from public, anon, authenticated;
create trigger inspiration_interest_trip before insert or update on public.inspiration_interest
  for each row execute function public.inspiration_interest_trip();

-- ===========================================================================
-- Change proposals
-- ===========================================================================

create table public.change_proposals (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  -- The itinerary version this change was written against.
  itinerary_id uuid not null references public.itineraries (id) on delete cascade,
  base_version integer not null check (base_version >= 1),
  proposed_by uuid references public.profiles (id) on delete set null,
  origin text not null check (origin in ('member', 'ai_alternative')),
  parent_id uuid references public.change_proposals (id) on delete cascade,
  inspiration_id uuid references public.inspiration_items (id) on delete set null,
  status text not null check (status in ('suggested', 'open', 'applied', 'rejected', 'withdrawn', 'superseded')),
  kind text not null check (kind in ('replace_item', 'add_item', 'remove_item', 'adjust_cost', 'alternative')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  reason text not null default '' check (char_length(reason) <= 500),
  -- Structured operations (validated by the server, src/domain/proposals).
  change jsonb not null check (jsonb_typeof(change) = 'object' and pg_column_size(change) <= 16384),
  -- Group-safe reconciliation result when created (codes and plan totals only).
  evaluation jsonb not null check (jsonb_typeof(evaluation) = 'object' and pg_column_size(evaluation) <= 16384),
  input_revision text not null check (char_length(input_revision) between 1 and 128),
  -- Idempotency: one proposal per client submission.
  client_key uuid,
  -- For AI suggestions on this proposal: when they were requested and what came back.
  alternatives jsonb check (alternatives is null or (jsonb_typeof(alternatives) = 'object' and pg_column_size(alternatives) <= 4096)),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  applied_itinerary_id uuid references public.itineraries (id) on delete set null,
  constraint change_proposals_parent check ((origin = 'ai_alternative') = (parent_id is not null)),
  constraint change_proposals_decided check ((status in ('suggested', 'open')) = (decided_at is null))
);

create unique index change_proposals_client_key on public.change_proposals (proposed_by, client_key) where client_key is not null;
create index change_proposals_trip_idx on public.change_proposals (trip_id, created_at desc);

alter table public.itineraries
  add constraint itineraries_proposal_fk foreign key (proposal_id) references public.change_proposals (id) on delete set null;

create table public.proposal_responses (
  proposal_id uuid not null references public.change_proposals (id) on delete cascade,
  trip_id uuid not null,
  user_id uuid not null,
  response text not null check (response in ('approve', 'reject', 'request_changes')),
  note text check (char_length(note) <= 300),
  updated_at timestamptz not null default now(),
  primary key (proposal_id, user_id),
  foreign key (trip_id, user_id) references public.trip_members (trip_id, user_id) on delete cascade
);

-- Marks open proposals written against an older itinerary version as
-- superseded: they can never overwrite a newer plan.
create function public.supersede_stale_proposals(p_trip_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  with latest as (
    select i.id from public.itineraries i where i.trip_id = p_trip_id order by i.version desc limit 1
  ), stale as (
    update public.change_proposals p
       set status = 'superseded', decided_at = now()
     where p.trip_id = p_trip_id and p.status in ('open', 'suggested')
       and p.itinerary_id <> (select id from latest)
    returning p.id, p.title, p.origin
  )
  insert into public.decision_events (trip_id, kind, subject_id, detail)
  select p_trip_id, 'proposal_superseded', s.id, jsonb_build_object('title', s.title)
  from stale s where s.origin = 'member';
$$;

-- Server only (after authorizing the member and evaluating the change):
-- records a proposal against the CURRENT itinerary version. The proposer's
-- proposal counts as their approval, recorded explicitly.
create function public.create_change_proposal(p_actor uuid, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_itinerary public.itineraries%rowtype;
  v_id uuid;
  v_recent integer;
begin
  select * into v_itinerary from public.itineraries i
   where i.id = (p_payload ->> 'itinerary_id')::uuid and i.shareable;
  if not found or not exists (
    select 1 from public.trip_members m where m.trip_id = v_itinerary.trip_id and m.user_id = p_actor
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  -- Duplicate submission: return the existing proposal.
  if p_payload ? 'client_key' then
    select p.id into v_id from public.change_proposals p
     where p.proposed_by = p_actor and p.client_key = (p_payload ->> 'client_key')::uuid;
    if v_id is not null then
      return v_id;
    end if;
  end if;

  perform 1 from public.trips where id = v_itinerary.trip_id for update;
  if v_itinerary.version <> (select max(version) from public.itineraries where trip_id = v_itinerary.trip_id) then
    raise exception 'version_not_current' using errcode = 'P0001';
  end if;
  -- Limits how often anyone can probe the group's private budgets.
  select count(*) into v_recent from public.change_proposals p
   where p.proposed_by = p_actor and p.origin = 'member' and p.created_at >= now() - interval '24 hours';
  if v_recent >= 20 then
    raise exception 'limit_proposals' using errcode = 'P0001';
  end if;

  insert into public.change_proposals (
    trip_id, itinerary_id, base_version, proposed_by, origin, inspiration_id, status, kind,
    title, reason, change, evaluation, input_revision, client_key
  ) values (
    v_itinerary.trip_id, v_itinerary.id, v_itinerary.version, p_actor, 'member',
    (select i.id from public.inspiration_items i
      where i.id = (p_payload ->> 'inspiration_id')::uuid and i.trip_id = v_itinerary.trip_id),
    'open', p_payload ->> 'kind', p_payload ->> 'title', coalesce(p_payload ->> 'reason', ''),
    p_payload -> 'change', p_payload -> 'evaluation', p_payload ->> 'input_revision',
    (p_payload ->> 'client_key')::uuid
  ) returning id into v_id;

  insert into public.proposal_responses (proposal_id, trip_id, user_id, response)
  values (v_id, v_itinerary.trip_id, p_actor, 'approve');
  insert into public.decision_events (trip_id, actor_id, kind, subject_id, detail)
  values (v_itinerary.trip_id, p_actor, 'proposal_created', v_id,
          jsonb_build_object('title', p_payload ->> 'title', 'version', v_itinerary.version));
  return v_id;
end;
$$;

-- A member approves, rejects or asks for changes. Rejection closes the
-- proposal (changes need everyone). Proposals on an older version can't be
-- answered.
create function public.respond_to_proposal(p_proposal_id uuid, p_response text, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.change_proposals%rowtype;
  v_members integer;
  v_approved integer;
begin
  select * into v_p from public.change_proposals where id = p_proposal_id;
  if not found or not exists (
    select 1 from public.trip_members m where m.trip_id = v_p.trip_id and m.user_id = auth.uid()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_response not in ('approve', 'reject', 'request_changes') or char_length(coalesce(p_note, '')) > 300 then
    raise exception 'invalid_response' using errcode = '22023';
  end if;
  perform 1 from public.trips where id = v_p.trip_id for update;
  perform public.supersede_stale_proposals(v_p.trip_id);
  select * into v_p from public.change_proposals where id = p_proposal_id;
  if v_p.status = 'superseded' then
    raise exception 'proposal_stale' using errcode = 'P0001';
  end if;
  if v_p.status <> 'open' then
    raise exception 'proposal_closed' using errcode = 'P0001';
  end if;

  insert into public.proposal_responses (proposal_id, trip_id, user_id, response, note, updated_at)
  values (p_proposal_id, v_p.trip_id, auth.uid(), p_response, nullif(btrim(p_note), ''), now())
  on conflict (proposal_id, user_id) do update
    set response = excluded.response, note = excluded.note, updated_at = now();

  if p_response = 'reject' then
    update public.change_proposals set status = 'rejected', decided_at = now() where id = p_proposal_id;
    insert into public.decision_events (trip_id, actor_id, kind, subject_id, detail)
    values (v_p.trip_id, auth.uid(), 'proposal_rejected', p_proposal_id, jsonb_build_object('title', v_p.title));
  end if;

  select count(*) into v_members from public.trip_members m where m.trip_id = v_p.trip_id;
  select count(*) into v_approved from public.proposal_responses r
    join public.trip_members m on m.trip_id = r.trip_id and m.user_id = r.user_id
   where r.proposal_id = p_proposal_id and r.response = 'approve';
  return jsonb_build_object('members', v_members, 'approved', v_approved,
                            'status', (select status from public.change_proposals where id = p_proposal_id));
end;
$$;

-- The proposer withdraws their own open proposal.
create function public.withdraw_proposal(p_proposal_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.change_proposals%rowtype;
begin
  select * into v_p from public.change_proposals where id = p_proposal_id for update;
  if not found or v_p.proposed_by is distinct from auth.uid() or v_p.origin <> 'member' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_p.status <> 'open' then
    raise exception 'proposal_closed' using errcode = 'P0001';
  end if;
  update public.change_proposals set status = 'withdrawn', decided_at = now() where id = p_proposal_id;
  insert into public.decision_events (trip_id, actor_id, kind, subject_id, detail)
  values (v_p.trip_id, auth.uid(), 'proposal_withdrawn', p_proposal_id, jsonb_build_object('title', v_p.title));
end;
$$;

-- A member turns an AI suggestion into a real proposal (never automatic).
-- It's then theirs: their adoption counts as their approval.
create function public.adopt_alternative(p_proposal_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.change_proposals%rowtype;
begin
  select * into v_p from public.change_proposals where id = p_proposal_id;
  if not found or not exists (
    select 1 from public.trip_members m where m.trip_id = v_p.trip_id and m.user_id = auth.uid()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from public.trips where id = v_p.trip_id for update;
  perform public.supersede_stale_proposals(v_p.trip_id);
  select * into v_p from public.change_proposals where id = p_proposal_id;
  if v_p.status = 'superseded' then
    raise exception 'proposal_stale' using errcode = 'P0001';
  end if;
  if v_p.status <> 'suggested' then
    raise exception 'proposal_closed' using errcode = 'P0001';
  end if;

  update public.change_proposals set status = 'open', proposed_by = auth.uid() where id = p_proposal_id;
  insert into public.proposal_responses (proposal_id, trip_id, user_id, response)
  values (p_proposal_id, v_p.trip_id, auth.uid(), 'approve')
  on conflict (proposal_id, user_id) do update set response = 'approve', updated_at = now();
  insert into public.decision_events (trip_id, actor_id, kind, subject_id, detail)
  values (v_p.trip_id, auth.uid(), 'proposal_adopted', p_proposal_id, jsonb_build_object('title', v_p.title));
end;
$$;

-- Server only: applies an approved proposal as a NEW itinerary version.
-- Refuses unless, inside this transaction:
--   * the proposal is open and written against the current version;
--   * every current member has approved it;
--   * the group inputs are exactly the ones the server just re-evaluated
--     the change against (p_snapshot), so no check-in changed in between.
-- The payload (items, costs, totals) is computed deterministically by the
-- server from the base version and the proposal's operations.
create function public.apply_change_proposal(p_proposal_id uuid, p_actor uuid, p_snapshot jsonb, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.change_proposals%rowtype;
  v_base public.itineraries%rowtype;
  v_id uuid;
  v_members integer;
  v_approved integer;
  v_item jsonb;
  v_cost jsonb;
  v_pos integer := 0;
  v_now jsonb;
begin
  select * into v_p from public.change_proposals where id = p_proposal_id;
  if not found or not exists (
    select 1 from public.trip_members m where m.trip_id = v_p.trip_id and m.user_id = p_actor
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from public.trips where id = v_p.trip_id for update;
  select * into v_p from public.change_proposals where id = p_proposal_id for update;
  if v_p.status = 'applied' then
    return v_p.applied_itinerary_id; -- duplicate submission
  end if;
  if v_p.status <> 'open' then
    raise exception 'proposal_closed' using errcode = 'P0001';
  end if;

  select * into v_base from public.itineraries where id = v_p.itinerary_id;
  if v_base.version <> (select max(version) from public.itineraries where trip_id = v_p.trip_id) then
    perform public.supersede_stale_proposals(v_p.trip_id);
    raise exception 'proposal_stale' using errcode = 'P0001';
  end if;

  select count(*) into v_members from public.trip_members m where m.trip_id = v_p.trip_id;
  select count(*) into v_approved from public.proposal_responses r
    join public.trip_members m on m.trip_id = r.trip_id and m.user_id = r.user_id
   where r.proposal_id = p_proposal_id and r.response = 'approve';
  if v_approved < v_members then
    raise exception 'approvals_missing' using errcode = 'P0001';
  end if;

  -- Same members and check-ins as when the server evaluated the change.
  -- The server's timestamp has millisecond precision.
  v_now := public.planning_snapshot_of(v_p.trip_id);
  if (v_now ->> 'member_count')::integer <> (p_snapshot ->> 'member_count')::integer
     or (v_now ->> 'submitted_count')::integer <> (p_snapshot ->> 'submitted_count')::integer
     or ((v_now ->> 'last_submitted_at') is null) <> ((p_snapshot ->> 'last_submitted_at') is null)
     or abs(extract(epoch from (v_now ->> 'last_submitted_at')::timestamptz)
            - extract(epoch from (p_snapshot ->> 'last_submitted_at')::timestamptz)) >= 0.001 then
    raise exception 'inputs_changed' using errcode = 'P0001';
  end if;

  insert into public.itineraries (
    trip_id, option_id, request_id, proposal_id, version, input_revision, participant_count, model, status,
    overview, validation, per_person_cents, cost_completeness, budget_fit
  ) values (
    v_p.trip_id, v_base.option_id, null, v_p.id, v_base.version + 1, p_payload ->> 'input_revision',
    (p_payload ->> 'participant_count')::smallint, v_base.model, p_payload ->> 'status',
    p_payload -> 'overview', p_payload -> 'validation',
    (p_payload ->> 'per_person_cents')::integer, p_payload ->> 'cost_completeness', p_payload ->> 'budget_fit'
  ) returning id into v_id;

  for v_item in select * from jsonb_array_elements(coalesce(p_payload -> 'items', '[]'::jsonb)) loop
    insert into public.itinerary_items (
      itinerary_id, trip_id, day, date, position, slot, kind, title, details, duration_minutes, optional, source_refs
    ) values (
      v_id, v_p.trip_id, (v_item ->> 'day')::smallint, (v_item ->> 'date')::date,
      (v_item ->> 'position')::smallint, v_item ->> 'slot', v_item ->> 'kind', v_item ->> 'title',
      coalesce(v_item ->> 'details', ''), (v_item ->> 'duration_minutes')::smallint,
      coalesce((v_item ->> 'optional')::boolean, false), '{}'
    );
  end loop;

  for v_cost in select * from jsonb_array_elements(coalesce(p_payload -> 'costs', '[]'::jsonb)) loop
    v_pos := v_pos + 1;
    insert into public.plan_cost_items (
      trip_id, itinerary_id, position, category, label, allocation, amount_cents, evidence, source_refs, note
    ) values (
      v_p.trip_id, v_id, v_pos, v_cost ->> 'category', v_cost ->> 'label', v_cost ->> 'allocation',
      (v_cost ->> 'amount_cents')::integer, v_cost ->> 'evidence', '{}', v_cost ->> 'note'
    );
  end loop;

  update public.change_proposals
     set status = 'applied', decided_at = now(), applied_itinerary_id = v_id
   where id = p_proposal_id;
  insert into public.decision_events (trip_id, actor_id, kind, subject_id, detail)
  values (v_p.trip_id, p_actor, 'proposal_applied', p_proposal_id,
          jsonb_build_object('title', v_p.title, 'version', v_base.version + 1, 'members', v_members));
  -- Everything else written against the old version is now stale.
  perform public.supersede_stale_proposals(v_p.trip_id);
  return v_id;
end;
$$;

-- ===========================================================================
-- AI alternatives: any member may request them for a proposal
-- ===========================================================================

alter table public.ai_generation_requests drop constraint ai_generation_requests_kind_check;
alter table public.ai_generation_requests
  add constraint ai_generation_requests_kind_check check (kind in ('recommendations', 'itinerary', 'alternative'));

-- Same as 20261204000000 except: an 'alternative' may be requested by any
-- member (with the same limits), and carries no option.
create or replace function public.ai_begin_generation(
  p_trip_id uuid,
  p_user_id uuid,
  p_kind text,
  p_input_revision text,
  p_participant_count integer,
  p_option_id uuid,
  p_model text,
  p_reserve_micros bigint,
  p_limits jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_since timestamptz := now() - interval '24 hours';
  v_user_count integer;
  v_trip_count integer;
  v_app_count integer;
  v_app_micros bigint;
begin
  if p_reserve_micros is null or p_reserve_micros < 0 then
    raise exception 'invalid_reservation' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.trip_members m
    where m.trip_id = p_trip_id and m.user_id = p_user_id
      and (m.role = 'organizer' or p_kind = 'alternative')
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_kind = 'alternative' and p_option_id is not null then
    raise exception 'invalid_option' using errcode = '22023';
  end if;
  if p_option_id is not null and not exists (
    select 1 from public.recommendation_options o
    where o.id = p_option_id and o.trip_id = p_trip_id and o.verdict = 'recommended'
  ) then
    raise exception 'invalid_option' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('tripsync.ai.budget'));

  update public.ai_generation_requests
     set status = 'failed', error_code = 'abandoned', finished_at = now()
   where status = 'running' and created_at < now() - interval '10 minutes';

  if exists (
    select 1 from public.ai_generation_requests r
    where r.trip_id = p_trip_id and r.kind = p_kind and r.status = 'running'
  ) then
    raise exception 'generation_in_progress' using errcode = 'P0001';
  end if;

  select count(*) into v_user_count from public.ai_generation_requests r
   where r.requested_by = p_user_id and r.created_at >= v_since;
  select count(*) into v_trip_count from public.ai_generation_requests r
   where r.trip_id = p_trip_id and r.created_at >= v_since;
  select count(*) into v_app_count from public.ai_generation_requests r
   where r.created_at >= v_since;
  select coalesce(sum(case when e.kind = 'call' then e.estimated_micros
                           when e.status = 'reserved' then e.reserved_micros
                           else 0 end), 0)
    into v_app_micros
    from public.ai_usage_events e where e.created_at >= v_since;

  if v_user_count >= (p_limits ->> 'user_daily_generations')::integer then
    raise exception 'limit_user' using errcode = 'P0001';
  elsif v_trip_count >= (p_limits ->> 'trip_daily_generations')::integer then
    raise exception 'limit_trip' using errcode = 'P0001';
  elsif v_app_count >= (p_limits ->> 'app_daily_generations')::integer then
    raise exception 'limit_app' using errcode = 'P0001';
  elsif v_app_micros + p_reserve_micros > (p_limits ->> 'app_daily_micros')::bigint then
    raise exception 'limit_spend' using errcode = 'P0001';
  end if;

  insert into public.ai_generation_requests
    (trip_id, requested_by, kind, input_revision, participant_count, option_id, model)
  values (p_trip_id, p_user_id, p_kind, p_input_revision, p_participant_count, p_option_id, p_model)
  returning id into v_id;

  insert into public.ai_usage_events
    (request_id, user_id, trip_id, kind, operation, model, status, reserved_micros)
  values (v_id, p_user_id, p_trip_id, 'reservation', p_kind, p_model, 'reserved', p_reserve_micros);

  return v_id;
end;
$$;

-- Server only: saves AI alternatives for a proposal as suggestions (never
-- applied, never open for responses until a member adopts one), records the
-- outcome on the parent, and closes the generation.
create function public.save_alternatives(p_request_id uuid, p_parent_id uuid, p_payload jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.ai_generation_requests%rowtype;
  v_parent public.change_proposals%rowtype;
  v_alt jsonb;
  v_n integer := 0;
begin
  select * into v_req from public.ai_generation_requests where id = p_request_id for update;
  if not found or v_req.status <> 'running' or v_req.kind <> 'alternative' then
    raise exception 'request_not_running' using errcode = 'P0001';
  end if;
  select * into v_parent from public.change_proposals where id = p_parent_id and trip_id = v_req.trip_id for update;
  if not found or v_parent.origin <> 'member' then
    raise exception 'invalid_parent' using errcode = '22023';
  end if;

  for v_alt in select * from jsonb_array_elements(coalesce(p_payload -> 'alternatives', '[]'::jsonb)) loop
    v_n := v_n + 1;
    insert into public.change_proposals (
      trip_id, itinerary_id, base_version, proposed_by, origin, parent_id, status, kind,
      title, reason, change, evaluation, input_revision
    ) values (
      v_req.trip_id, v_parent.itinerary_id, v_parent.base_version, v_req.requested_by, 'ai_alternative', p_parent_id,
      'suggested', 'alternative', v_alt ->> 'title', coalesce(v_alt ->> 'reason', ''),
      v_alt -> 'change', v_alt -> 'evaluation', v_req.input_revision
    );
  end loop;

  update public.change_proposals
     set alternatives = jsonb_build_object(
       'requested_at', now(), 'found', v_n, 'goal', p_payload ->> 'goal',
       'note', left(coalesce(p_payload ->> 'note', ''), 400))
   where id = p_parent_id;
  update public.ai_generation_requests set status = 'succeeded', finished_at = now() where id = v_req.id;
  update public.ai_usage_events set status = 'released'
   where request_id = v_req.id and kind = 'reservation' and status = 'reserved';
  return v_n;
end;
$$;

-- ===========================================================================
-- Booking & task coordination
-- ===========================================================================

create table public.trip_tasks (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null,
  created_by uuid not null default auth.uid(),
  category text not null check (category in ('lodging', 'transport', 'activity', 'other')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  assignee uuid,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'booked', 'done')),
  -- A link a traveler provides (e.g. a listing). Never fetched.
  link text check (link is null or (link ~ '^https://[^\s]+$' and char_length(link) <= 2048)),
  note text check (char_length(note) <= 500),
  -- What the traveler says they paid or were quoted, in cents. Not verified.
  reported_cents integer check (reported_cents between 0 and 100000000),
  needs_verification boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (trip_id, created_by) references public.trip_members (trip_id, user_id) on delete cascade,
  -- Assignee must be a member of this trip; cleared if they leave.
  foreign key (trip_id, assignee) references public.trip_members (trip_id, user_id) on delete set null (assignee)
);

create index trip_tasks_trip_idx on public.trip_tasks (trip_id, created_at);

create trigger trip_tasks_touch before update on public.trip_tasks
  for each row execute function public.touch_updated_at();

-- ===========================================================================
-- RLS and grants
-- ===========================================================================

alter table public.decision_events enable row level security;
alter table public.destination_decisions enable row level security;
alter table public.destination_votes enable row level security;
alter table public.plan_approvals enable row level security;
alter table public.change_proposals enable row level security;
alter table public.proposal_responses enable row level security;
alter table public.inspiration_items enable row level security;
alter table public.inspiration_interest enable row level security;
alter table public.trip_tasks enable row level security;

revoke all on public.decision_events, public.destination_decisions, public.destination_votes,
  public.plan_approvals, public.change_proposals, public.proposal_responses, public.inspiration_items,
  public.inspiration_interest, public.trip_tasks from public, anon, authenticated;

-- Read-only for members; written only through the functions above.
grant select on public.decision_events, public.destination_decisions, public.plan_approvals,
  public.change_proposals, public.proposal_responses to authenticated;
-- Ballots: members read only their own (tallies come from destination_tally).
grant select on public.destination_votes to authenticated;
-- Inspiration and tasks are edited directly, within the policies below.
grant select, insert, delete on public.inspiration_items to authenticated;
grant update (title, note, place, use_in_planning) on public.inspiration_items to authenticated;
grant select, insert, delete on public.inspiration_interest to authenticated;
grant select, insert, delete on public.trip_tasks to authenticated;
grant update (category, title, assignee, status, link, note, reported_cents, needs_verification)
  on public.trip_tasks to authenticated;

grant all on public.decision_events, public.destination_decisions, public.destination_votes,
  public.plan_approvals, public.change_proposals, public.proposal_responses, public.inspiration_items,
  public.inspiration_interest, public.trip_tasks to service_role;

create policy "Members read decision history" on public.decision_events
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = decision_events.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members read destination decisions" on public.destination_decisions
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = destination_decisions.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members read their own ballot" on public.destination_votes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Members read plan approvals" on public.plan_approvals
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = plan_approvals.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members read proposals" on public.change_proposals
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = change_proposals.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members read proposal responses" on public.proposal_responses
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = proposal_responses.trip_id and m.user_id = (select auth.uid())
  ));

create policy "Members read inspiration" on public.inspiration_items
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = inspiration_items.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members add inspiration as themselves" on public.inspiration_items
  for insert to authenticated with check (added_by = (select auth.uid()) and exists (
    select 1 from public.trip_members m where m.trip_id = inspiration_items.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members edit their own inspiration" on public.inspiration_items
  for update to authenticated using (added_by = (select auth.uid())) with check (added_by = (select auth.uid()));
create policy "Members remove their own inspiration" on public.inspiration_items
  for delete to authenticated using (added_by = (select auth.uid()));

create policy "Members read interest" on public.inspiration_interest
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = inspiration_interest.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members mark their own interest" on public.inspiration_interest
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Members unmark their own interest" on public.inspiration_interest
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "Members read tasks" on public.trip_tasks
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = trip_tasks.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members add tasks as themselves" on public.trip_tasks
  for insert to authenticated with check (created_by = (select auth.uid()) and exists (
    select 1 from public.trip_members m where m.trip_id = trip_tasks.trip_id and m.user_id = (select auth.uid())
  ));
-- The creator, the assignee or the organizer may update or remove a task.
create policy "Task owners update tasks" on public.trip_tasks
  for update to authenticated
  using (created_by = (select auth.uid()) or assignee = (select auth.uid()) or exists (
    select 1 from public.trip_members m
    where m.trip_id = trip_tasks.trip_id and m.user_id = (select auth.uid()) and m.role = 'organizer'
  ))
  with check (exists (
    select 1 from public.trip_members m where m.trip_id = trip_tasks.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Task owners remove tasks" on public.trip_tasks
  for delete to authenticated
  using (created_by = (select auth.uid()) or exists (
    select 1 from public.trip_members m
    where m.trip_id = trip_tasks.trip_id and m.user_id = (select auth.uid()) and m.role = 'organizer'
  ));

-- ===========================================================================
-- Function privileges
-- ===========================================================================

revoke execute on function
  public.open_destination_decision(uuid),
  public.cast_destination_vote(uuid, uuid),
  public.close_destination_decision(uuid),
  public.respond_to_plan(uuid, uuid, text, jsonb, jsonb),
  public.plan_approval_state(uuid),
  public.planning_revision_of(uuid),
  public.supersede_stale_proposals(uuid),
  public.create_change_proposal(uuid, jsonb),
  public.respond_to_proposal(uuid, text, text),
  public.withdraw_proposal(uuid),
  public.adopt_alternative(uuid),
  public.apply_change_proposal(uuid, uuid, jsonb, jsonb),
  public.save_alternatives(uuid, uuid, jsonb)
from public, anon, authenticated;

grant execute on function
  public.open_destination_decision(uuid),
  public.cast_destination_vote(uuid, uuid),
  public.close_destination_decision(uuid),
  public.plan_approval_state(uuid),
  public.respond_to_proposal(uuid, text, text),
  public.withdraw_proposal(uuid),
  public.adopt_alternative(uuid)
to authenticated;

grant execute on function
  public.respond_to_plan(uuid, uuid, text, jsonb, jsonb),
  public.planning_revision_of(uuid),
  public.supersede_stale_proposals(uuid),
  public.create_change_proposal(uuid, jsonb),
  public.apply_change_proposal(uuid, uuid, jsonb, jsonb),
  public.save_alternatives(uuid, uuid, jsonb)
to service_role;
