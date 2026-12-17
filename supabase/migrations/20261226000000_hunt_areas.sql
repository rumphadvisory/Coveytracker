-- Hunt areas: the places a club sets up for a kind of hunting: dove fields now; ponds (waterfowl) and deer areas
-- next. Each has an optional outline, crop and planting date, numbered stands (pins or just a count) and hazards
-- (no-shoot lines). Set up by owners/managers in the self-serve walkthrough (online, like courses).
-- Scouting marks, prep work and dove shoots point at an area through area_id.
create table if not exists public.hunt_areas (
  id             uuid primary key default gen_random_uuid(),
  property_id    uuid not null references public.properties (id) on delete cascade,
  kind           text not null default 'dove_field' check (kind in ('dove_field', 'pond', 'deer_area')),
  name           text not null check (char_length(name) between 1 and 120),
  acres          numeric check (acres is null or acres between 0 and 100000),
  boundary       jsonb,
  lat            double precision,
  lng            double precision,
  crops          text[] not null default '{}',
  planted_on     date,
  electric_fence boolean,
  burn           boolean,
  stand_count    int check (stand_count is null or stand_count between 0 and 200),
  stands         jsonb not null default '[]'::jsonb,
  hazards        jsonb not null default '[]'::jsonb,
  notes          text check (char_length(notes) <= 2000),
  sort           int not null default 0,
  archived       boolean not null default false,
  created_by     uuid references auth.users (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now()
);
create index if not exists hunt_areas_property on public.hunt_areas (property_id, kind, sort);
alter table public.hunt_areas enable row level security;

drop policy if exists "members read hunt areas" on public.hunt_areas;
create policy "members read hunt areas" on public.hunt_areas
  for select using (public.is_member(property_id) or public.is_platform_admin());
drop policy if exists "managers write hunt areas" on public.hunt_areas;
create policy "managers write hunt areas" on public.hunt_areas
  for all using (public.is_manager(property_id)) with check (public.is_manager(property_id));

grant select, insert, update, delete on public.hunt_areas to authenticated;
grant all on public.hunt_areas to service_role;

-- Which area a scouting mark, a prep job or a shoot belongs to.
alter table public.gps_marks add column if not exists area_id uuid references public.hunt_areas (id) on delete set null;
alter table public.habitat_work add column if not exists area_id uuid references public.hunt_areas (id) on delete set null;
alter table public.dove_shoots add column if not exists area_id uuid references public.hunt_areas (id) on delete set null;

-- Combine keeps hunt areas with the land; split leaves them with the original place (like the preserve ledger).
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
  update public.dove_shoots set property_id = p_target where property_id = p_source;
  update public.bird_lots set property_id = p_target where property_id = p_source;
  update public.bird_releases set property_id = p_target where property_id = p_source;
  update public.preserve_hunters set property_id = p_target where property_id = p_source;
  update public.hunt_areas set property_id = p_target where property_id = p_source;
  perform public.merge_properties_inner(p_target, p_source);
end;
$$;
revoke all on function public.merge_properties(uuid, uuid) from public;
grant execute on function public.merge_properties(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
