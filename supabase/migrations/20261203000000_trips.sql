-- Trips, membership, invitations, traveler check-ins and reusable preferences.
--
-- Privilege model (project has automatic API grants disabled):
--   * Table GRANTs decide which operations a role may attempt.
--   * RLS policies decide which rows those operations may touch.
--   * Writes that must be atomic, or that need to read across travelers
--     without exposing private rows, go through a small set of
--     SECURITY DEFINER functions. Each one:
--       - pins search_path to '' and schema-qualifies every object,
--       - derives the caller from auth.uid() (never from an argument),
--       - checks membership/role itself before touching data,
--       - returns only the minimum the caller needs,
--       - has EXECUTE granted explicitly to the roles that need it.
--
-- RLS policies only ever reference the caller's own trip_members rows, so
-- there are no recursive policies and no policy helper functions.

-- ===========================================================================
-- Tables
-- ===========================================================================

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  destination_mode text not null default 'open'
    check (destination_mode in ('open', 'known')),
  destination text check (char_length(btrim(destination)) between 1 and 120),
  expected_group_size smallint check (expected_group_size between 2 and 20),
  status text not null default 'gathering'
    check (status in ('gathering', 'planning', 'booked', 'completed', 'cancelled')),
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trips_destination_matches_mode
    check ((destination_mode = 'known') = (destination is not null))
);

create index trips_created_by_idx on public.trips (created_by);

create table public.trip_members (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'traveler' check (role in ('organizer', 'traveler')),
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

create index trip_members_user_id_idx on public.trip_members (user_id);

-- Invitation links. The token is a 128-hex-char bearer secret (two v4 UUIDs
-- from the server's CSPRNG, ~244 bits) readable only by the trip's organizers,
-- so they can re-copy the link. Links expire, can be revoked, and are capped.
create table public.trip_invitations (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  token text not null unique
    default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
    check (token ~ '^[0-9a-f]{64}$'),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days'),
  max_uses integer not null default 25 check (max_uses between 1 and 50),
  use_count integer not null default 0 check (use_count >= 0),
  revoked_at timestamptz,
  constraint trip_invitations_expiry_window
    check (expires_at > created_at and expires_at <= created_at + interval '30 days')
);

create index trip_invitations_trip_id_idx on public.trip_invitations (trip_id);

-- One check-in per traveler per trip. Holds private data (budget, needs), so
-- only its owner can read it. Others see anonymized aggregates through
-- public.get_group_sync_inputs(). The budget lives in its own columns and is
-- forbidden inside `answers`, so it can never leak through the answers blob.
create table public.trip_checkins (
  trip_id uuid not null,
  user_id uuid not null default auth.uid(),
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  answers jsonb not null default '{}'::jsonb,
  current_step text check (char_length(current_step) <= 40),
  budget_max_cents integer check (budget_max_cents between 1000 and 2000000),
  budget_is_hard boolean,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id),
  -- Only members can hold a check-in; leaving a trip removes it.
  foreign key (trip_id, user_id) references public.trip_members (trip_id, user_id) on delete cascade,
  constraint trip_checkins_answers_shape check (
    jsonb_typeof(answers) = 'object'
    and not (answers ?| array['budget', 'budgetMaxCents', 'budget_max_cents'])
    and pg_column_size(answers) <= 32768
  ),
  constraint trip_checkins_submitted_consistency check (
    (status = 'submitted') = (submitted_at is not null)
  ),
  constraint trip_checkins_submitted_has_budget check (
    status = 'draft' or (budget_max_cents is not null and budget_is_hard is not null)
  )
);

-- Reusable defaults (departure city, style, needs) that prefill future check-ins.
create table public.traveler_preferences (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb check (
    jsonb_typeof(preferences) = 'object' and pg_column_size(preferences) <= 16384
  ),
  updated_at timestamptz not null default now()
);

-- ===========================================================================
-- updated_at maintenance (reuses public.touch_updated_at from 20261202000000)
-- ===========================================================================

create trigger trips_touch_updated_at
  before update on public.trips
  for each row execute function public.touch_updated_at();

create trigger trip_checkins_touch_updated_at
  before update on public.trip_checkins
  for each row execute function public.touch_updated_at();

create trigger traveler_preferences_touch_updated_at
  before update on public.traveler_preferences
  for each row execute function public.touch_updated_at();

-- ===========================================================================
-- Row Level Security
-- ===========================================================================

alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_invitations enable row level security;
alter table public.trip_checkins enable row level security;
alter table public.traveler_preferences enable row level security;

-- trip_members: you can see your own memberships. Fellow members are listed
-- through public.get_trip_roster(), which returns only display-safe fields.
create policy "trip_members: read own"
  on public.trip_members for select
  to authenticated
  using (user_id = (select auth.uid()));

-- trips: visible to members only.
create policy "trips: members read"
  on public.trips for select
  to authenticated
  using (
    exists (
      select 1 from public.trip_members m
      where m.trip_id = trips.id and m.user_id = (select auth.uid())
    )
  );

-- trip_invitations: organizers of the trip can read, create and revoke.
create policy "trip_invitations: organizers read"
  on public.trip_invitations for select
  to authenticated
  using (
    exists (
      select 1 from public.trip_members m
      where m.trip_id = trip_invitations.trip_id
        and m.user_id = (select auth.uid())
        and m.role = 'organizer'
    )
  );

create policy "trip_invitations: organizers create"
  on public.trip_invitations for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.trip_members m
      where m.trip_id = trip_invitations.trip_id
        and m.user_id = (select auth.uid())
        and m.role = 'organizer'
    )
  );

create policy "trip_invitations: organizers revoke"
  on public.trip_invitations for update
  to authenticated
  using (
    exists (
      select 1 from public.trip_members m
      where m.trip_id = trip_invitations.trip_id
        and m.user_id = (select auth.uid())
        and m.role = 'organizer'
    )
  )
  with check (
    exists (
      select 1 from public.trip_members m
      where m.trip_id = trip_invitations.trip_id
        and m.user_id = (select auth.uid())
        and m.role = 'organizer'
    )
  );

-- trip_checkins: strictly your own. Membership is enforced by the FK.
create policy "trip_checkins: read own"
  on public.trip_checkins for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "trip_checkins: create own"
  on public.trip_checkins for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "trip_checkins: update own"
  on public.trip_checkins for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- traveler_preferences: strictly your own.
create policy "traveler_preferences: read own"
  on public.traveler_preferences for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "traveler_preferences: create own"
  on public.traveler_preferences for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "traveler_preferences: update own"
  on public.traveler_preferences for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ===========================================================================
-- Table grants (least privilege)
-- ===========================================================================

revoke all on table
  public.trips, public.trip_members, public.trip_invitations,
  public.trip_checkins, public.traveler_preferences
from public, anon, authenticated;

-- trips and trip_members are written only by the functions below, so users
-- can never create memberships or assign themselves a role directly.
grant select on table public.trips to authenticated;
grant select on table public.trip_members to authenticated;

-- Organizers insert only trip_id; token, created_by and expiry come from
-- defaults. They may only change revoked_at afterwards.
grant select on table public.trip_invitations to authenticated;
grant insert (trip_id) on table public.trip_invitations to authenticated;
grant update (revoked_at) on table public.trip_invitations to authenticated;

grant select on table public.trip_checkins to authenticated;
grant insert (trip_id, status, answers, current_step, budget_max_cents, budget_is_hard, submitted_at)
  on table public.trip_checkins to authenticated;
grant update (status, answers, current_step, budget_max_cents, budget_is_hard, submitted_at)
  on table public.trip_checkins to authenticated;

grant select on table public.traveler_preferences to authenticated;
grant insert (preferences) on table public.traveler_preferences to authenticated;
grant update (preferences) on table public.traveler_preferences to authenticated;

grant select, insert, update, delete on table
  public.trips, public.trip_members, public.trip_invitations,
  public.trip_checkins, public.traveler_preferences
to service_role;

-- ===========================================================================
-- Functions
-- ===========================================================================

-- Creates a trip and the caller's organizer membership in one transaction.
create function public.create_trip(
  p_name text,
  p_destination_mode text,
  p_destination text,
  p_expected_group_size smallint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  -- Basic abuse guard: at most 20 new trips per user per day.
  if (
    select count(*) from public.trips
    where created_by = v_uid and created_at > now() - interval '1 day'
  ) >= 20 then
    raise exception 'trip_limit_reached' using errcode = 'P0001';
  end if;

  insert into public.trips (name, destination_mode, destination, expected_group_size, created_by)
  values (
    btrim(p_name),
    p_destination_mode,
    case when p_destination_mode = 'known' then nullif(btrim(p_destination), '') end,
    p_expected_group_size,
    v_uid
  )
  returning id into v_trip_id;

  insert into public.trip_members (trip_id, user_id, role)
  values (v_trip_id, v_uid, 'organizer');

  return v_trip_id;
end;
$$;

-- Public preview for an invitation link. Reveals the trip name and the
-- organizer's display name only for a currently valid token.
create function public.get_trip_invitation_preview(p_token text)
returns table (status text, trip_name text, organizer_name text, member_count integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_inv public.trip_invitations%rowtype;
  v_trip public.trips%rowtype;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return query select 'invalid'::text, null::text, null::text, null::integer;
    return;
  end if;

  select * into v_inv from public.trip_invitations i where i.token = p_token;
  if not found then
    return query select 'invalid'::text, null::text, null::text, null::integer;
    return;
  end if;

  select * into v_trip from public.trips t where t.id = v_inv.trip_id;

  if v_inv.revoked_at is not null or v_trip.status = 'cancelled' then
    return query select 'revoked'::text, null::text, null::text, null::integer;
  elsif v_inv.expires_at <= now() then
    return query select 'expired'::text, null::text, null::text, null::integer;
  elsif v_inv.use_count >= v_inv.max_uses then
    return query select 'exhausted'::text, null::text, null::text, null::integer;
  else
    return query
      select
        'valid'::text,
        v_trip.name,
        coalesce(p.display_name, 'Your organizer'),
        (select count(*)::integer from public.trip_members m where m.trip_id = v_trip.id)
      from public.profiles p
      where p.id = v_inv.created_by;
  end if;
end;
$$;

-- Joins the caller to the invitation's trip as a traveler. Idempotent for
-- existing members (and does not consume a use for them).
create function public.accept_trip_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.trip_invitations%rowtype;
  v_trip_status text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'invitation_invalid' using errcode = 'P0001';
  end if;

  -- Lock the invitation so concurrent joins cannot exceed max_uses.
  select * into v_inv from public.trip_invitations i where i.token = p_token for update;
  if not found then
    raise exception 'invitation_invalid' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.trip_members m
    where m.trip_id = v_inv.trip_id and m.user_id = v_uid
  ) then
    return v_inv.trip_id;
  end if;

  select t.status into v_trip_status from public.trips t where t.id = v_inv.trip_id;

  if v_inv.revoked_at is not null or v_trip_status = 'cancelled' then
    raise exception 'invitation_revoked' using errcode = 'P0001';
  elsif v_inv.expires_at <= now() then
    raise exception 'invitation_expired' using errcode = 'P0001';
  elsif v_inv.use_count >= v_inv.max_uses then
    raise exception 'invitation_exhausted' using errcode = 'P0001';
  elsif (select count(*) from public.trip_members m where m.trip_id = v_inv.trip_id) >= 20 then
    raise exception 'trip_full' using errcode = 'P0001';
  end if;

  insert into public.trip_members (trip_id, user_id, role)
  values (v_inv.trip_id, v_uid, 'traveler')
  on conflict (trip_id, user_id) do nothing;

  update public.trip_invitations set use_count = use_count + 1 where id = v_inv.id;

  return v_inv.trip_id;
end;
$$;

-- Lists a trip's travelers for its members: display name, role, join time
-- and check-in progress. Never returns preferences, budgets or emails.
create function public.get_trip_roster(p_trip_id uuid)
returns table (
  user_id uuid,
  display_name text,
  role text,
  joined_at timestamptz,
  checkin_status text,
  is_me boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (
    select 1 from public.trip_members m where m.trip_id = p_trip_id and m.user_id = v_uid
  ) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  return query
    select
      m.user_id,
      coalesce(p.display_name, 'Traveler'),
      m.role,
      m.joined_at,
      coalesce(c.status, 'not_started'),
      m.user_id = v_uid
    from public.trip_members m
    join public.profiles p on p.id = m.user_id
    left join public.trip_checkins c on c.trip_id = m.trip_id and c.user_id = m.user_id
    where m.trip_id = p_trip_id
    order by (m.role = 'organizer') desc, m.joined_at;
end;
$$;

-- Privacy-preserving inputs for Group Sync. Callable by any member, so it is
-- designed as if its output were shown to every member:
--   * per-traveler records carry no user id, are ordered independently of the
--     roster, and contain only non-sensitive preferences;
--   * identifying or sensitive fields (departure city, dietary and
--     accessibility needs, free-text notes) are returned only as aggregates
--     that are not linked to any record;
--   * budgets appear only as a coarse band, and only once at least 3 exist,
--     so no single traveler's budget can be inferred.
create function public.get_group_sync_inputs(p_trip_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_member_count integer;
  v_budget_count integer;
  v_hard_count integer;
  v_min_budget integer;
  v_band text;
  v_checkins jsonb;
  v_needs jsonb;
  v_departures jsonb;
begin
  if v_uid is null or not exists (
    select 1 from public.trip_members m where m.trip_id = p_trip_id and m.user_id = v_uid
  ) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  select count(*) into v_member_count from public.trip_members m where m.trip_id = p_trip_id;

  select
    count(*),
    count(*) filter (where c.budget_is_hard),
    min(c.budget_max_cents)
  into v_budget_count, v_hard_count, v_min_budget
  from public.trip_checkins c
  where c.trip_id = p_trip_id and c.status = 'submitted' and c.budget_max_cents is not null;

  if v_budget_count >= 3 then
    v_band := case
      when v_min_budget < 15000 then 'under_150'
      when v_min_budget < 25000 then '150_250'
      when v_min_budget < 40000 then '250_400'
      when v_min_budget < 60000 then '400_600'
      when v_min_budget < 100000 then '600_1000'
      else '1000_plus'
    end;
  end if;

  -- Shareable per-traveler preferences, with sensitive keys removed and the
  -- needs-derived non-negotiables filtered out of the list.
  select coalesce(jsonb_agg(
    (c.answers - array['departureCity', 'dietary', 'dietaryNotes', 'accessibility', 'accessibilityNotes', 'notes'])
      || jsonb_build_object('nonNegotiables', (
        select coalesce(jsonb_agg(n), '[]'::jsonb)
        from jsonb_array_elements(
          case when jsonb_typeof(c.answers -> 'nonNegotiables') = 'array'
               then c.answers -> 'nonNegotiables' else '[]'::jsonb end
        ) n
        where n #>> '{}' not in ('dietary', 'accessibility')
      ))
    order by md5(c.user_id::text || c.trip_id::text)
  ), '[]'::jsonb)
  into v_checkins
  from public.trip_checkins c
  where c.trip_id = p_trip_id and c.status = 'submitted';

  -- Needs as unlinked tallies: {"dietary": {"vegan": 2}, "accessibility": {...}, "notes_count": n}.
  select jsonb_build_object(
    'dietary', coalesce((
      select jsonb_object_agg(item, cnt) from (
        select d #>> '{}' as item, count(*) as cnt
        from public.trip_checkins c,
             jsonb_array_elements(case when jsonb_typeof(c.answers -> 'dietary') = 'array'
                                       then c.answers -> 'dietary' else '[]'::jsonb end) d
        where c.trip_id = p_trip_id and c.status = 'submitted'
        group by 1
      ) t), '{}'::jsonb),
    'accessibility', coalesce((
      select jsonb_object_agg(item, cnt) from (
        select a #>> '{}' as item, count(*) as cnt
        from public.trip_checkins c,
             jsonb_array_elements(case when jsonb_typeof(c.answers -> 'accessibility') = 'array'
                                       then c.answers -> 'accessibility' else '[]'::jsonb end) a
        where c.trip_id = p_trip_id and c.status = 'submitted'
        group by 1
      ) t), '{}'::jsonb),
    'notes_count', (
      select count(*) from public.trip_checkins c
      where c.trip_id = p_trip_id and c.status = 'submitted'
        and (coalesce(c.answers ->> 'dietaryNotes', '') <> '' or coalesce(c.answers ->> 'accessibilityNotes', '') <> '')
    )
  ) into v_needs;

  -- Distinct departure cities, alphabetized so order reveals nothing.
  select coalesce(jsonb_agg(city order by city), '[]'::jsonb)
  into v_departures
  from (
    select distinct btrim(c.answers ->> 'departureCity') as city
    from public.trip_checkins c
    where c.trip_id = p_trip_id and c.status = 'submitted'
      and coalesce(btrim(c.answers ->> 'departureCity'), '') <> ''
  ) d;

  return jsonb_build_object(
    'member_count', v_member_count,
    'checkins', v_checkins,
    'needs', v_needs,
    'departures', v_departures,
    'budget', jsonb_build_object(
      'submitted_count', v_budget_count,
      'hard_count', v_hard_count,
      'band', v_band
    )
  );
end;
$$;

revoke execute on function
  public.create_trip(text, text, text, smallint),
  public.get_trip_invitation_preview(text),
  public.accept_trip_invitation(text),
  public.get_trip_roster(uuid),
  public.get_group_sync_inputs(uuid)
from public, anon, authenticated;

grant execute on function
  public.create_trip(text, text, text, smallint),
  public.accept_trip_invitation(text),
  public.get_trip_roster(uuid),
  public.get_group_sync_inputs(uuid)
to authenticated;

-- Invitation previews are shown before sign-in.
grant execute on function public.get_trip_invitation_preview(text) to anon, authenticated;
