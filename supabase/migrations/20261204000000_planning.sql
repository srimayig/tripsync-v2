-- Milestone 3: AI-assisted planning.
--
-- Trust model
--   * Members READ their trip's plans through RLS (select policies below).
--   * Plans, usage records and generation status are WRITTEN only by the
--     server's trusted writer (service_role), via the security-definer
--     functions in this file, after the app has authenticated the caller and
--     checked membership and role. Users can't write these tables directly,
--     so nobody can forge recommendations, validation results, evidence
--     status or usage records through the public API.
--   * Individual budgets are read only by `get_planning_inputs`, which only
--     service_role may execute. They never leave the server.
--   * The organizer's option selection is a user write, through
--     `select_trip_option`, which checks the organizer role itself.

-- ---------------------------------------------------------------------------
-- Generation requests and usage accounting
-- ---------------------------------------------------------------------------

create table public.ai_generation_requests (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  requested_by uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('recommendations', 'itinerary')),
  status text not null default 'running'
    check (status in ('running', 'succeeded', 'failed')),
  -- Group inputs the plan was built from (see src/domain/planning/freshness.ts).
  input_revision text not null check (char_length(input_revision) between 1 and 128),
  participant_count smallint not null check (participant_count between 1 and 20),
  option_id uuid,
  model text not null check (char_length(model) between 1 and 80),
  -- Safe, user-facing error category only; never provider messages or secrets.
  error_code text check (error_code in (
    'timeout', 'quota', 'unavailable', 'malformed', 'invalid_plan', 'abandoned', 'internal'
  )),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint ai_generation_requests_finished check ((status = 'running') = (finished_at is null)),
  constraint ai_generation_requests_error check ((status = 'failed') = (error_code is not null))
);

-- At most one generation of each kind runs per trip at a time.
create unique index ai_generation_requests_one_running
  on public.ai_generation_requests (trip_id, kind) where status = 'running';
create index ai_generation_requests_trip_idx on public.ai_generation_requests (trip_id, created_at desc);
create index ai_generation_requests_user_idx on public.ai_generation_requests (requested_by, created_at desc);

-- One row per provider call (stage), plus one reservation row per request.
create table public.ai_usage_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.ai_generation_requests (id) on delete set null,
  user_id uuid references public.profiles (id) on delete set null,
  trip_id uuid references public.trips (id) on delete set null,
  kind text not null check (kind in ('reservation', 'call')),
  operation text not null check (char_length(operation) between 1 and 60),
  model text not null check (char_length(model) between 1 and 80),
  status text not null check (status in ('reserved', 'released', 'succeeded', 'failed')),
  -- Money is tracked in micro-dollars (1e-6 USD) and is an ESTIMATE based on
  -- configured prices; it is not the provider's bill.
  reserved_micros bigint not null default 0 check (reserved_micros >= 0),
  estimated_micros bigint not null default 0 check (estimated_micros >= 0),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  thinking_tokens integer check (thinking_tokens >= 0),
  tool_prompt_tokens integer check (tool_prompt_tokens >= 0),
  grounded_requests smallint check (grounded_requests >= 0),
  latency_ms integer check (latency_ms >= 0),
  created_at timestamptz not null default now()
);

create index ai_usage_events_created_idx on public.ai_usage_events (created_at);
create index ai_usage_events_request_idx on public.ai_usage_events (request_id);

-- ---------------------------------------------------------------------------
-- Recommendations
-- ---------------------------------------------------------------------------

create table public.recommendation_sets (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  request_id uuid not null unique references public.ai_generation_requests (id) on delete cascade,
  input_revision text not null check (char_length(input_revision) between 1 and 128),
  participant_count smallint not null check (participant_count between 1 and 20),
  model text not null check (char_length(model) between 1 and 80),
  -- Group-safe content only: assumptions, blockers, search queries, group view.
  summary jsonb not null default '{}'::jsonb
    check (jsonb_typeof(summary) = 'object' and pg_column_size(summary) <= 65536),
  created_at timestamptz not null default now()
);

create index recommendation_sets_trip_idx on public.recommendation_sets (trip_id, created_at desc);

create table public.recommendation_options (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.recommendation_sets (id) on delete cascade,
  trip_id uuid not null references public.trips (id) on delete cascade,
  position smallint not null check (position between 1 and 10),
  verdict text not null check (verdict in ('recommended', 'rejected')),
  title text not null check (char_length(title) between 1 and 80),
  destination text not null check (char_length(destination) between 1 and 120),
  region text not null check (char_length(region) between 1 and 120),
  content jsonb not null check (jsonb_typeof(content) = 'object' and pg_column_size(content) <= 65536),
  validation jsonb not null check (jsonb_typeof(validation) = 'object' and pg_column_size(validation) <= 65536),
  per_person_cents integer check (per_person_cents between 0 and 100000000),
  cost_completeness text not null check (cost_completeness in ('complete', 'partial')),
  budget_fit text not null check (budget_fit in ('fits', 'stretch', 'over_preferred', 'over_hard', 'unknown')),
  created_at timestamptz not null default now(),
  unique (set_id, position)
);

create index recommendation_options_trip_idx on public.recommendation_options (trip_id);

-- The organizer's choice of option to develop. This is NOT group approval.
create table public.trip_selections (
  trip_id uuid primary key references public.trips (id) on delete cascade,
  option_id uuid not null references public.recommendation_options (id) on delete cascade,
  selected_by uuid references public.profiles (id) on delete set null,
  selected_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Itineraries
-- ---------------------------------------------------------------------------

create table public.itineraries (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  option_id uuid not null references public.recommendation_options (id) on delete cascade,
  request_id uuid not null unique references public.ai_generation_requests (id) on delete cascade,
  version integer not null check (version >= 1),
  input_revision text not null check (char_length(input_revision) between 1 and 128),
  participant_count smallint not null check (participant_count between 1 and 20),
  model text not null check (char_length(model) between 1 and 80),
  status text not null check (status in ('valid', 'needs_review')),
  overview jsonb not null check (jsonb_typeof(overview) = 'object' and pg_column_size(overview) <= 65536),
  validation jsonb not null check (jsonb_typeof(validation) = 'object' and pg_column_size(validation) <= 65536),
  per_person_cents integer check (per_person_cents between 0 and 100000000),
  cost_completeness text not null check (cost_completeness in ('complete', 'partial')),
  budget_fit text not null check (budget_fit in ('fits', 'stretch', 'over_preferred', 'over_hard', 'unknown')),
  created_at timestamptz not null default now(),
  unique (trip_id, version)
);

create table public.itinerary_items (
  id uuid primary key default gen_random_uuid(),
  itinerary_id uuid not null references public.itineraries (id) on delete cascade,
  trip_id uuid not null references public.trips (id) on delete cascade,
  day smallint not null check (day between 1 and 15),
  date date,
  position smallint not null check (position between 1 and 20),
  slot text not null check (slot in ('travel', 'morning', 'afternoon', 'evening', 'overnight')),
  kind text not null check (kind in ('activity', 'meal', 'travel', 'stay', 'free_time')),
  title text not null check (char_length(title) between 1 and 120),
  details text not null default '' check (char_length(details) <= 400),
  duration_minutes smallint check (duration_minutes between 0 and 720),
  optional boolean not null default false,
  source_refs smallint[] not null default '{}' check (cardinality(source_refs) <= 6),
  unique (itinerary_id, day, position)
);

create index itinerary_items_itinerary_idx on public.itinerary_items (itinerary_id);

-- ---------------------------------------------------------------------------
-- Costs and sources (belong to exactly one option or itinerary)
-- ---------------------------------------------------------------------------

create table public.plan_cost_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  option_id uuid references public.recommendation_options (id) on delete cascade,
  itinerary_id uuid references public.itineraries (id) on delete cascade,
  position smallint not null check (position between 1 and 40),
  category text not null check (category in (
    'transport', 'lodging', 'food', 'activities', 'local_transport', 'fees', 'contingency', 'other'
  )),
  label text not null check (char_length(label) between 1 and 120),
  allocation text not null check (allocation in ('per_person', 'shared')),
  -- Per person when allocation = 'per_person', group total when 'shared'.
  amount_cents integer check (amount_cents between 0 and 100000000),
  evidence text not null check (evidence in ('unknown', 'estimated', 'source_supported', 'verified', 'confirmed')),
  source_refs smallint[] not null default '{}' check (cardinality(source_refs) <= 6),
  note text check (char_length(note) <= 200),
  constraint plan_cost_items_owner check (num_nonnulls(option_id, itinerary_id) = 1),
  constraint plan_cost_items_unknown check ((amount_cents is null) = (evidence = 'unknown'))
);

create index plan_cost_items_option_idx on public.plan_cost_items (option_id);
create index plan_cost_items_itinerary_idx on public.plan_cost_items (itinerary_id);

create table public.plan_sources (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  set_id uuid references public.recommendation_sets (id) on delete cascade,
  itinerary_id uuid references public.itineraries (id) on delete cascade,
  ref smallint not null check (ref between 1 and 60),
  kind text not null check (kind in ('web', 'maps')),
  title text not null check (char_length(title) between 1 and 300),
  -- Only links returned by the provider's grounding metadata are stored.
  url text not null check (url ~ '^https://' and char_length(url) <= 2048),
  constraint plan_sources_owner check (num_nonnulls(set_id, itinerary_id) = 1)
);

create unique index plan_sources_set_ref on public.plan_sources (set_id, ref) where set_id is not null;
create unique index plan_sources_itinerary_ref on public.plan_sources (itinerary_id, ref) where itinerary_id is not null;

-- ---------------------------------------------------------------------------
-- Grants and RLS
-- ---------------------------------------------------------------------------

alter table public.ai_generation_requests enable row level security;
alter table public.ai_usage_events enable row level security;
alter table public.recommendation_sets enable row level security;
alter table public.recommendation_options enable row level security;
alter table public.trip_selections enable row level security;
alter table public.itineraries enable row level security;
alter table public.itinerary_items enable row level security;
alter table public.plan_cost_items enable row level security;
alter table public.plan_sources enable row level security;

revoke all on public.ai_generation_requests, public.ai_usage_events, public.recommendation_sets,
  public.recommendation_options, public.trip_selections, public.itineraries, public.itinerary_items,
  public.plan_cost_items, public.plan_sources from public, anon, authenticated;

-- Members read their trip's plans. No user can read usage accounting.
grant select on public.ai_generation_requests, public.recommendation_sets, public.recommendation_options,
  public.trip_selections, public.itineraries, public.itinerary_items, public.plan_cost_items,
  public.plan_sources to authenticated;

grant all on public.ai_generation_requests, public.ai_usage_events, public.recommendation_sets,
  public.recommendation_options, public.trip_selections, public.itineraries, public.itinerary_items,
  public.plan_cost_items, public.plan_sources to service_role;

-- Every member policy references only the caller's own trip_members row.
create policy "Members read generation status" on public.ai_generation_requests
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = ai_generation_requests.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members read recommendation sets" on public.recommendation_sets
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = recommendation_sets.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members read recommendation options" on public.recommendation_options
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = recommendation_options.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members read the selection" on public.trip_selections
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = trip_selections.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members read itineraries" on public.itineraries
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = itineraries.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members read itinerary items" on public.itinerary_items
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = itinerary_items.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members read cost items" on public.plan_cost_items
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = plan_cost_items.trip_id and m.user_id = (select auth.uid())
  ));
create policy "Members read sources" on public.plan_sources
  for select to authenticated using (exists (
    select 1 from public.trip_members m where m.trip_id = plan_sources.trip_id and m.user_id = (select auth.uid())
  ));

-- ---------------------------------------------------------------------------
-- Functions: planning inputs (service_role only)
-- ---------------------------------------------------------------------------

-- Full planning inputs for a trip: every submitted check-in with its budget,
-- WITHOUT names, emails or user ids. Only the server's trusted writer may
-- call this, after the app has checked the caller's membership and role.
create function public.get_planning_inputs(p_trip_id uuid)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'trip', (
      select jsonb_build_object(
        'destination_mode', t.destination_mode,
        'destination', t.destination,
        'expected_group_size', t.expected_group_size,
        'status', t.status
      ) from public.trips t where t.id = p_trip_id
    ),
    'member_count', (select count(*) from public.trip_members m where m.trip_id = p_trip_id),
    'submitted_count', (
      select count(*) from public.trip_checkins c where c.trip_id = p_trip_id and c.status = 'submitted'
    ),
    'last_submitted_at', (
      select max(c.submitted_at) from public.trip_checkins c where c.trip_id = p_trip_id and c.status = 'submitted'
    ),
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'answers', c.answers,
        'budget_max_cents', c.budget_max_cents,
        'budget_is_hard', c.budget_is_hard
      ) order by random())
      from public.trip_checkins c
      where c.trip_id = p_trip_id and c.status = 'submitted'
    ), '[]'::jsonb)
  );
$$;

-- What members may know about how current a plan is: counts and the latest
-- submission time. Nothing per traveler.
create function public.get_planning_snapshot(p_trip_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.trip_members m where m.trip_id = p_trip_id and m.user_id = auth.uid()
  ) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'member_count', (select count(*) from public.trip_members m where m.trip_id = p_trip_id),
    'submitted_count', (
      select count(*) from public.trip_checkins c where c.trip_id = p_trip_id and c.status = 'submitted'
    ),
    'last_submitted_at', (
      select max(c.submitted_at) from public.trip_checkins c where c.trip_id = p_trip_id and c.status = 'submitted'
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Functions: generation lifecycle and limits (service_role only)
-- ---------------------------------------------------------------------------

-- Atomically: expire abandoned runs, refuse a duplicate in-flight generation,
-- enforce per-user, per-trip and app-wide limits over a rolling 24 hours, then
-- create the request and reserve its worst-case estimated cost. A global
-- advisory lock serializes reservations so concurrent requests can't each
-- see room under a limit and all proceed.
create function public.ai_begin_generation(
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
  -- Defense in depth: the server authorizes first, but the database also
  -- insists the requester organizes this trip and the option is the trip's own.
  if not exists (
    select 1 from public.trip_members m
    where m.trip_id = p_trip_id and m.user_id = p_user_id and m.role = 'organizer'
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_option_id is not null and not exists (
    select 1 from public.recommendation_options o
    where o.id = p_option_id and o.trip_id = p_trip_id and o.verdict = 'recommended'
  ) then
    raise exception 'invalid_option' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('tripsync.ai.budget'));

  -- A crashed or timed-out run must not block the trip forever. Its
  -- reservation stays counted (conservative) because we can't know its cost.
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
  -- Spend = recorded call estimates + reservations not yet released.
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

-- Records one provider call's actual usage against a running request.
create function public.ai_record_call(
  p_request_id uuid,
  p_operation text,
  p_model text,
  p_succeeded boolean,
  p_usage jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.ai_generation_requests%rowtype;
begin
  select * into v_req from public.ai_generation_requests where id = p_request_id;
  if not found then
    raise exception 'unknown_request' using errcode = 'P0001';
  end if;
  insert into public.ai_usage_events (
    request_id, user_id, trip_id, kind, operation, model, status, estimated_micros,
    input_tokens, output_tokens, thinking_tokens, tool_prompt_tokens, grounded_requests, latency_ms
  ) values (
    p_request_id, v_req.requested_by, v_req.trip_id, 'call', p_operation, p_model,
    case when p_succeeded then 'succeeded' else 'failed' end,
    greatest(coalesce((p_usage ->> 'estimated_micros')::bigint, 0), 0),
    (p_usage ->> 'input_tokens')::integer,
    (p_usage ->> 'output_tokens')::integer,
    (p_usage ->> 'thinking_tokens')::integer,
    (p_usage ->> 'tool_prompt_tokens')::integer,
    (p_usage ->> 'grounded_requests')::smallint,
    (p_usage ->> 'latency_ms')::integer
  );
end;
$$;

-- Marks a request failed and releases its reservation (actual calls stay recorded).
create function public.ai_fail_generation(p_request_id uuid, p_error_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ai_generation_requests
     set status = 'failed', error_code = p_error_code, finished_at = now()
   where id = p_request_id and status = 'running';
  update public.ai_usage_events
     set status = 'released'
   where request_id = p_request_id and kind = 'reservation' and status = 'reserved';
end;
$$;

-- ---------------------------------------------------------------------------
-- Functions: saving results atomically (service_role only)
-- ---------------------------------------------------------------------------

-- Saves a recommendation set with its options, cost items and sources, and
-- completes the request, in one transaction. Refuses if the request is no
-- longer running (e.g. it was expired as abandoned), so a late result can't
-- land after the fact.
create function public.save_recommendation_set(p_request_id uuid, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.ai_generation_requests%rowtype;
  v_set_id uuid;
  v_option jsonb;
  v_option_id uuid;
  v_cost jsonb;
  v_source jsonb;
  v_pos integer := 0;
  v_cost_pos integer;
begin
  select * into v_req from public.ai_generation_requests where id = p_request_id for update;
  if not found or v_req.status <> 'running' or v_req.kind <> 'recommendations' then
    raise exception 'request_not_running' using errcode = 'P0001';
  end if;

  insert into public.recommendation_sets (trip_id, request_id, input_revision, participant_count, model, summary)
  values (v_req.trip_id, v_req.id, v_req.input_revision, v_req.participant_count, v_req.model,
          coalesce(p_payload -> 'summary', '{}'::jsonb))
  returning id into v_set_id;

  for v_source in select * from jsonb_array_elements(coalesce(p_payload -> 'sources', '[]'::jsonb)) loop
    insert into public.plan_sources (trip_id, set_id, ref, kind, title, url)
    values (v_req.trip_id, v_set_id, (v_source ->> 'ref')::smallint, v_source ->> 'kind',
            v_source ->> 'title', v_source ->> 'url');
  end loop;

  for v_option in select * from jsonb_array_elements(coalesce(p_payload -> 'options', '[]'::jsonb)) loop
    v_pos := v_pos + 1;
    insert into public.recommendation_options (
      set_id, trip_id, position, verdict, title, destination, region, content, validation,
      per_person_cents, cost_completeness, budget_fit
    ) values (
      v_set_id, v_req.trip_id, v_pos, v_option ->> 'verdict', v_option ->> 'title',
      v_option ->> 'destination', v_option ->> 'region', v_option -> 'content', v_option -> 'validation',
      (v_option ->> 'per_person_cents')::integer, v_option ->> 'cost_completeness', v_option ->> 'budget_fit'
    ) returning id into v_option_id;

    v_cost_pos := 0;
    for v_cost in select * from jsonb_array_elements(coalesce(v_option -> 'costs', '[]'::jsonb)) loop
      v_cost_pos := v_cost_pos + 1;
      insert into public.plan_cost_items (
        trip_id, option_id, position, category, label, allocation, amount_cents, evidence, source_refs, note
      ) values (
        v_req.trip_id, v_option_id, v_cost_pos, v_cost ->> 'category', v_cost ->> 'label',
        v_cost ->> 'allocation', (v_cost ->> 'amount_cents')::integer, v_cost ->> 'evidence',
        coalesce((select array_agg(x::smallint) from jsonb_array_elements_text(v_cost -> 'source_refs') x), '{}'),
        v_cost ->> 'note'
      );
    end loop;
  end loop;

  update public.ai_generation_requests set status = 'succeeded', finished_at = now() where id = v_req.id;
  update public.ai_usage_events set status = 'released'
   where request_id = v_req.id and kind = 'reservation' and status = 'reserved';
  return v_set_id;
end;
$$;

-- Saves an itinerary version (items, costs, sources) and completes the
-- request. Versions are assigned here, under a row lock on the trip, so two
-- saves can never claim the same version or overwrite each other.
create function public.save_itinerary(p_request_id uuid, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.ai_generation_requests%rowtype;
  v_id uuid;
  v_version integer;
  v_item jsonb;
  v_cost jsonb;
  v_source jsonb;
  v_pos integer := 0;
begin
  select * into v_req from public.ai_generation_requests where id = p_request_id for update;
  if not found or v_req.status <> 'running' or v_req.kind <> 'itinerary' or v_req.option_id is null then
    raise exception 'request_not_running' using errcode = 'P0001';
  end if;

  perform 1 from public.trips where id = v_req.trip_id for update;
  select coalesce(max(version), 0) + 1 into v_version from public.itineraries where trip_id = v_req.trip_id;

  insert into public.itineraries (
    trip_id, option_id, request_id, version, input_revision, participant_count, model, status,
    overview, validation, per_person_cents, cost_completeness, budget_fit
  ) values (
    v_req.trip_id, v_req.option_id, v_req.id, v_version, v_req.input_revision, v_req.participant_count,
    v_req.model, p_payload ->> 'status', p_payload -> 'overview', p_payload -> 'validation',
    (p_payload ->> 'per_person_cents')::integer, p_payload ->> 'cost_completeness', p_payload ->> 'budget_fit'
  ) returning id into v_id;

  for v_item in select * from jsonb_array_elements(coalesce(p_payload -> 'items', '[]'::jsonb)) loop
    insert into public.itinerary_items (
      itinerary_id, trip_id, day, date, position, slot, kind, title, details, duration_minutes, optional, source_refs
    ) values (
      v_id, v_req.trip_id, (v_item ->> 'day')::smallint, (v_item ->> 'date')::date,
      (v_item ->> 'position')::smallint, v_item ->> 'slot', v_item ->> 'kind', v_item ->> 'title',
      coalesce(v_item ->> 'details', ''), (v_item ->> 'duration_minutes')::smallint,
      coalesce((v_item ->> 'optional')::boolean, false),
      coalesce((select array_agg(x::smallint) from jsonb_array_elements_text(v_item -> 'source_refs') x), '{}')
    );
  end loop;

  for v_cost in select * from jsonb_array_elements(coalesce(p_payload -> 'costs', '[]'::jsonb)) loop
    v_pos := v_pos + 1;
    insert into public.plan_cost_items (
      trip_id, itinerary_id, position, category, label, allocation, amount_cents, evidence, source_refs, note
    ) values (
      v_req.trip_id, v_id, v_pos, v_cost ->> 'category', v_cost ->> 'label', v_cost ->> 'allocation',
      (v_cost ->> 'amount_cents')::integer, v_cost ->> 'evidence',
      coalesce((select array_agg(x::smallint) from jsonb_array_elements_text(v_cost -> 'source_refs') x), '{}'),
      v_cost ->> 'note'
    );
  end loop;

  for v_source in select * from jsonb_array_elements(coalesce(p_payload -> 'sources', '[]'::jsonb)) loop
    insert into public.plan_sources (trip_id, itinerary_id, ref, kind, title, url)
    values (v_req.trip_id, v_id, (v_source ->> 'ref')::smallint, v_source ->> 'kind',
            v_source ->> 'title', v_source ->> 'url');
  end loop;

  update public.ai_generation_requests set status = 'succeeded', finished_at = now() where id = v_req.id;
  update public.ai_usage_events set status = 'released'
   where request_id = v_req.id and kind = 'reservation' and status = 'reserved';
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Functions: organizer selection (authenticated)
-- ---------------------------------------------------------------------------

-- The organizer picks a recommended option to develop. Only the trip's
-- organizer may do this, only for a recommended (not rejected) option from
-- their own trip. This records a choice, not group approval.
create function public.select_trip_option(p_option_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip_id uuid;
  v_verdict text;
begin
  select o.trip_id, o.verdict into v_trip_id, v_verdict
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

  insert into public.trip_selections (trip_id, option_id, selected_by, selected_at)
  values (v_trip_id, p_option_id, auth.uid(), now())
  on conflict (trip_id) do update
    set option_id = excluded.option_id, selected_by = excluded.selected_by, selected_at = excluded.selected_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------

revoke execute on function
  public.get_planning_inputs(uuid),
  public.get_planning_snapshot(uuid),
  public.ai_begin_generation(uuid, uuid, text, text, integer, uuid, text, bigint, jsonb),
  public.ai_record_call(uuid, text, text, boolean, jsonb),
  public.ai_fail_generation(uuid, text),
  public.save_recommendation_set(uuid, jsonb),
  public.save_itinerary(uuid, jsonb),
  public.select_trip_option(uuid)
from public, anon, authenticated;

grant execute on function
  public.get_planning_inputs(uuid),
  public.ai_begin_generation(uuid, uuid, text, text, integer, uuid, text, bigint, jsonb),
  public.ai_record_call(uuid, text, text, boolean, jsonb),
  public.ai_fail_generation(uuid, text),
  public.save_recommendation_set(uuid, jsonb),
  public.save_itinerary(uuid, jsonb)
to service_role;

grant execute on function public.get_planning_snapshot(uuid), public.select_trip_option(uuid) to authenticated;
