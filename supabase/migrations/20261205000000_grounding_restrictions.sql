-- Provider compliance: content from Google Search / Google Maps grounding may
-- not be displayed to the whole trip (Gemini API Additional Terms: grounded
-- results are shown only to the end user who submitted the prompt, with
-- limited storage). Members may read only planning content generated
-- without external research (researchMode = 'none').
--
-- Everything stored before this migration was grounded (and has no
-- researchMode), so it becomes unreadable to members. Nothing is deleted:
-- the rows stay for a separately approved cleanup. Trip inputs, check-ins,
-- memberships, selections (decisions) and generation/usage history are
-- unaffected.
--
-- `shareable` on parents is derived from the stored research mode. Child
-- rows copy their parent's flag when inserted, so every member policy still
-- references only the row itself and the caller's own trip_members row.

-- Parents: derived, can't be written directly.
alter table public.recommendation_sets
  add column shareable boolean generated always as (coalesce(summary ->> 'researchMode', '') = 'none') stored;
alter table public.recommendation_options
  add column shareable boolean generated always as (coalesce(content ->> 'researchMode', '') = 'none') stored;
alter table public.itineraries
  add column shareable boolean generated always as (coalesce(overview ->> 'researchMode', '') = 'none') stored;

-- Children: copied from the parent on insert (existing rows: false).
alter table public.itinerary_items add column shareable boolean not null default false;
alter table public.plan_cost_items add column shareable boolean not null default false;
alter table public.plan_sources add column shareable boolean not null default false;

create function public.planning_child_shareable()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r jsonb := to_jsonb(new);
begin
  new.shareable := coalesce(
    (select s.shareable from public.recommendation_sets s where s.id = (r ->> 'set_id')::uuid),
    (select o.shareable from public.recommendation_options o where o.id = (r ->> 'option_id')::uuid),
    (select i.shareable from public.itineraries i where i.id = (r ->> 'itinerary_id')::uuid),
    false
  );
  return new;
end;
$$;

revoke execute on function public.planning_child_shareable() from public, anon, authenticated;

create trigger itinerary_items_shareable before insert or update on public.itinerary_items
  for each row execute function public.planning_child_shareable();
create trigger plan_cost_items_shareable before insert or update on public.plan_cost_items
  for each row execute function public.planning_child_shareable();
create trigger plan_sources_shareable before insert or update on public.plan_sources
  for each row execute function public.planning_child_shareable();

-- Member read policies: shareable content only.
drop policy "Members read recommendation sets" on public.recommendation_sets;
create policy "Members read shareable recommendation sets" on public.recommendation_sets
  for select to authenticated using (shareable and exists (
    select 1 from public.trip_members m where m.trip_id = recommendation_sets.trip_id and m.user_id = (select auth.uid())
  ));

drop policy "Members read recommendation options" on public.recommendation_options;
create policy "Members read shareable recommendation options" on public.recommendation_options
  for select to authenticated using (shareable and exists (
    select 1 from public.trip_members m where m.trip_id = recommendation_options.trip_id and m.user_id = (select auth.uid())
  ));

drop policy "Members read itineraries" on public.itineraries;
create policy "Members read shareable itineraries" on public.itineraries
  for select to authenticated using (shareable and exists (
    select 1 from public.trip_members m where m.trip_id = itineraries.trip_id and m.user_id = (select auth.uid())
  ));

drop policy "Members read itinerary items" on public.itinerary_items;
create policy "Members read shareable itinerary items" on public.itinerary_items
  for select to authenticated using (shareable and exists (
    select 1 from public.trip_members m where m.trip_id = itinerary_items.trip_id and m.user_id = (select auth.uid())
  ));

drop policy "Members read cost items" on public.plan_cost_items;
create policy "Members read shareable cost items" on public.plan_cost_items
  for select to authenticated using (shareable and exists (
    select 1 from public.trip_members m where m.trip_id = plan_cost_items.trip_id and m.user_id = (select auth.uid())
  ));

drop policy "Members read sources" on public.plan_sources;
create policy "Members read shareable sources" on public.plan_sources
  for select to authenticated using (shareable and exists (
    select 1 from public.trip_members m where m.trip_id = plan_sources.trip_id and m.user_id = (select auth.uid())
  ));

-- Selections may only point at shareable options from now on, so grounded
-- content can't be developed into new plans. Same as before otherwise.
create or replace function public.select_trip_option(p_option_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip_id uuid;
  v_verdict text;
  v_shareable boolean;
begin
  select o.trip_id, o.verdict, o.shareable into v_trip_id, v_verdict, v_shareable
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

  insert into public.trip_selections (trip_id, option_id, selected_by, selected_at)
  values (v_trip_id, p_option_id, auth.uid(), now())
  on conflict (trip_id) do update
    set option_id = excluded.option_id, selected_by = excluded.selected_by, selected_at = excluded.selected_at;
end;
$$;
