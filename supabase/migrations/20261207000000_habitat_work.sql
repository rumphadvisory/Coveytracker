-- Habitat work log: prescribed fire, mowing, discing, food plots, timber, herbicide, predator
-- control, water. Each entry belongs to the property (the land), optionally to a parcel and/or
-- course, and may carry the worked area as an outline (same shape format as boundaries).
-- Written through the app's offline outbox, so ids come from the client.

create table if not exists public.habitat_work (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  date        date not null default current_date,
  season      text not null,
  kind        text not null check (kind in ('burn', 'mow', 'disc', 'food_plot', 'timber', 'herbicide', 'predator', 'water', 'other')),
  status      text not null default 'done' check (status in ('done', 'planned')),
  acres       numeric check (acres is null or acres >= 0),
  area        jsonb,
  lat         double precision,
  lng         double precision,
  parcel_id   text,
  course_id   uuid references public.courses (id) on delete set null,
  notes       text check (char_length(notes) <= 2000),
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists habitat_work_property_date on public.habitat_work (property_id, date desc);
alter table public.habitat_work enable row level security;

drop policy if exists "members read habitat work" on public.habitat_work;
create policy "members read habitat work" on public.habitat_work
  for select using (public.is_member(property_id) or public.is_platform_admin());
drop policy if exists "members record habitat work" on public.habitat_work;
create policy "members record habitat work" on public.habitat_work
  for insert with check (public.is_member(property_id));
drop policy if exists "managers or creator update habitat work" on public.habitat_work;
create policy "managers or creator update habitat work" on public.habitat_work
  for update using (public.is_manager(property_id) or (created_by = auth.uid() and public.is_member(property_id)))
  with check (public.is_member(property_id));
drop policy if exists "managers or creator delete habitat work" on public.habitat_work;
create policy "managers or creator delete habitat work" on public.habitat_work
  for delete using (public.is_manager(property_id) or (created_by = auth.uid() and public.is_member(property_id)));

grant select, insert, update, delete on public.habitat_work to authenticated;

-- Combine and split keep habitat work with the land. The existing functions are kept as the
-- inner step (renamed once, not callable directly) and wrapped so this table moves too.
do $$
begin
  if not exists (select 1 from pg_proc where proname = 'merge_properties_inner') then
    alter function public.merge_properties(uuid, uuid) rename to merge_properties_inner;
  end if;
  if not exists (select 1 from pg_proc where proname = 'split_parcel_inner') then
    alter function public.split_parcel(uuid, text, text, uuid[]) rename to split_parcel_inner;
  end if;
end $$;
revoke all on function public.merge_properties_inner(uuid, uuid) from public, authenticated;
revoke all on function public.split_parcel_inner(uuid, text, text, uuid[]) from public, authenticated;

create or replace function public.merge_properties(p_target uuid, p_source uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_target = p_source then
    raise exception 'Choose two different properties';
  end if;
  if not (public.is_owner(p_target) and public.is_owner(p_source)) then
    raise exception 'You must be an owner of both properties';
  end if;
  update public.habitat_work set property_id = p_target where property_id = p_source;
  perform public.merge_properties_inner(p_target, p_source);
end;
$$;
revoke all on function public.merge_properties(uuid, uuid) from public;
grant execute on function public.merge_properties(uuid, uuid) to authenticated;

create or replace function public.split_parcel(p_property uuid, p_parcel text, p_name text, p_courses uuid[] default '{}')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_shape jsonb;
  v_ring  jsonb;
  v_new   uuid;
begin
  if not public.is_owner(p_property) then
    raise exception 'Only an owner of the farm can split off a parcel';
  end if;
  select e into v_shape
    from jsonb_array_elements(coalesce((select boundary from public.properties where id = p_property), '[]'::jsonb)) e
   where e->>'id' = p_parcel or (e->>'id' is null and e->>'name' = p_parcel)
   limit 1;
  v_ring := v_shape->'rings'->0;
  v_new := public.split_parcel_inner(p_property, p_parcel, p_name, p_courses);
  update public.habitat_work w set property_id = v_new, parcel_id = null
   where w.property_id = p_property
     and (w.parcel_id in (p_parcel, v_shape->>'id', v_shape->>'name')
          or w.course_id in (select c.id from public.courses c where c.property_id = v_new)
          or public.point_in_ring(w.lat, w.lng, v_ring));
  return v_new;
end;
$$;
revoke all on function public.split_parcel(uuid, text, text, uuid[]) from public;
grant execute on function public.split_parcel(uuid, text, text, uuid[]) to authenticated;

notify pgrst, 'reload schema';
