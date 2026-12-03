-- Profiles: one row per authenticated user. Trip-level tables (trips,
-- trip_members, preferences, invitations, itinerary, costs, proposals,
-- approvals) arrive in later migrations alongside the features using them.
--
-- Privilege model (the project has automatic API grants disabled):
--   * Table privileges decide WHICH operations a role may attempt.
--   * RLS policies decide WHICH ROWS those operations may touch.
-- Both must allow an action. Grant only what the policies are written for.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 80),
  avatar_url text check (avatar_url ~ '^https://' and char_length(avatar_url) <= 2048),
  home_city text check (char_length(home_city) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

-- Start from zero regardless of project defaults.
revoke all on table public.profiles from public, anon, authenticated;

-- Signed-in users may read rows (RLS narrows this to their own) and edit only
-- the user-facing columns. id, created_at and updated_at are not writable.
-- No INSERT: rows are created by the signup trigger below.
-- No DELETE: rows are removed by ON DELETE CASCADE when the auth user is deleted.
grant select on table public.profiles to authenticated;
grant update (display_name, avatar_url, home_city) on table public.profiles to authenticated;

-- Trusted server-side code only (bypasses RLS; key never reaches the browser).
grant select, insert, update, delete on table public.profiles to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

-- Users can read and edit only their own profile. Visibility to fellow trip
-- members will be granted by a trip-scoped policy, not by opening this up.
create policy "profiles: read own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "profiles: update own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- ---------------------------------------------------------------------------
-- Signup trigger: create a profile for each new auth user
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER is required because the inserting role (supabase_auth_admin)
-- has no privileges on public.profiles. It is safe because:
--   * search_path is empty and every object is schema-qualified, so callers
--     cannot shadow tables or functions;
--   * it only inserts the new user's own id and a sanitized display name;
--   * it returns `trigger`, so it cannot be invoked via SQL or the Data API,
--     and EXECUTE is revoked from API roles regardless.
-- Metadata is user-supplied at signup, so it is trimmed and truncated to fit
-- the column check; a bad value must never block account creation.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 80), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------

-- SECURITY INVOKER (default): runs with the updating user's own privileges.
create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.touch_updated_at() from public, anon, authenticated;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Backfill any users created before this migration (no-op on a fresh project).
-- ---------------------------------------------------------------------------

insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;
