-- Dove module: one row per dove shoot (a hunt on a dove field). Belongs to the land like hunts and habitat work.
-- Written through the app's offline outbox, so ids come from the client.
create table if not exists public.dove_shoots (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  season      text not null,
  date        date not null default current_date,
  field       text check (char_length(field) <= 120),
  course_id   uuid references public.courses (id) on delete set null,
  parcel_id   text,
  lat         double precision,
  lng         double precision,
  guns        int not null default 1 check (guns between 1 and 200),
  birds       int not null default 0 check (birds between 0 and 3000),
  shells      int check (shells is null or shells between 0 and 30000),
  my_birds    int check (my_birds is null or my_birds between 0 and 100),
  my_shells   int check (my_shells is null or my_shells between 0 and 2000),
  hours       numeric check (hours is null or hours between 0 and 24),
  started_at  timestamptz,
  weather     text,
  temperature text,
  wind        text,
  notes       text check (char_length(notes) <= 2000),
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists dove_shoots_property_date on public.dove_shoots (property_id, date desc);
alter table public.dove_shoots enable row level security;

drop policy if exists "members read dove shoots" on public.dove_shoots;
create policy "members read dove shoots" on public.dove_shoots
  for select using (public.is_member(property_id) or public.is_platform_admin());
drop policy if exists "members record dove shoots" on public.dove_shoots;
create policy "members record dove shoots" on public.dove_shoots
  for insert with check (public.is_member(property_id));
drop policy if exists "managers or creator update dove shoots" on public.dove_shoots;
create policy "managers or creator update dove shoots" on public.dove_shoots
  for update using (public.is_manager(property_id) or (created_by = auth.uid() and public.is_member(property_id)))
  with check (public.is_member(property_id));
drop policy if exists "managers or creator delete dove shoots" on public.dove_shoots;
create policy "managers or creator delete dove shoots" on public.dove_shoots
  for delete using (public.is_manager(property_id) or (created_by = auth.uid() and public.is_member(property_id)));

grant select, insert, update, delete on public.dove_shoots to authenticated;

-- Combine and split keep dove shoots with the land (same wrappers as habitat work, plus this table).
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
  update public.dove_shoots d set property_id = v_new, parcel_id = null
   where d.property_id = p_property
     and (d.parcel_id in (p_parcel, v_shape->>'id', v_shape->>'name')
          or d.course_id in (select c.id from public.courses c where c.property_id = v_new)
          or public.point_in_ring(d.lat, d.lng, v_ring));
  return v_new;
end;
$$;
revoke all on function public.split_parcel(uuid, text, text, uuid[]) from public;
grant execute on function public.split_parcel(uuid, text, text, uuid[]) to authenticated;

notify pgrst, 'reload schema';
