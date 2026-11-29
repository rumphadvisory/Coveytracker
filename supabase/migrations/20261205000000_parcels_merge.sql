-- Farms with parcels: a property (the farm) holds named parcels in properties.boundary
-- ([{ id, name, status, rings }]); each course can name its parcel. merge_properties folds a
-- second property (e.g. a parcel first set up on its own) into the farm; split_parcel does the
-- reverse, breaking a parcel off into its own property (an inheritance, a sale, a lease).

alter table public.courses add column if not exists parcel_id text;

create or replace function public.merge_properties(p_target uuid, p_source uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_source  public.properties;
  v_target  public.properties;
  v_shapes  jsonb := '[]'::jsonb;
  v_shape   jsonb;
  v_first   text := null;
  v_dog     record;
  v_twin    uuid;
begin
  if p_target = p_source then
    raise exception 'Choose two different properties';
  end if;
  if not (public.is_owner(p_target) and public.is_owner(p_source)) then
    raise exception 'You must be an owner of both properties';
  end if;
  select * into v_target from public.properties where id = p_target for update;
  select * into v_source from public.properties where id = p_source for update;

  -- The source's outlines become parcels of the farm (one empty parcel if it had none).
  if v_source.boundary is null or jsonb_array_length(v_source.boundary) = 0 then
    v_shapes := jsonb_build_array(jsonb_build_object('id', gen_random_uuid()::text, 'name', v_source.name, 'status', 'development', 'rings', '[]'::jsonb));
  else
    for v_shape in select * from jsonb_array_elements(v_source.boundary) loop
      v_shapes := v_shapes || jsonb_build_array(
        v_shape || jsonb_build_object(
          'id', gen_random_uuid()::text,
          'name', case when jsonb_array_length(v_source.boundary) = 1 then v_source.name else coalesce(v_shape->>'name', v_source.name) end,
          'status', coalesce(v_shape->>'status', 'active')));
    end loop;
  end if;
  v_first := v_shapes->0->>'id';
  update public.properties
     set boundary = coalesce(boundary, '[]'::jsonb) || v_shapes,
         lat = coalesce(lat, v_source.lat),
         lng = coalesce(lng, v_source.lng)
   where id = p_target;

  -- Dogs with the same name are the same dog: point the source dog's records at the farm's dog.
  for v_dog in select id, name from public.dogs where property_id = p_source loop
    select id into v_twin from public.dogs where property_id = p_target and lower(name) = lower(v_dog.name) limit 1;
    if v_twin is not null then
      update public.dog_runs set dog_id = v_twin where dog_id = v_dog.id;
      update public.gps_marks set dog_id = v_twin where dog_id = v_dog.id;
      update public.dog_tracks set dog_id = v_twin where dog_id = v_dog.id;
      delete from public.dogs where id = v_dog.id;
    end if;
  end loop;
  update public.dogs set property_id = p_target where property_id = p_source;

  -- Courses keep their outlines; with a single source parcel they're assigned to it.
  update public.courses
     set property_id = p_target,
         parcel_id = case when jsonb_array_length(v_shapes) = 1 then v_first else parcel_id end
   where property_id = p_source;

  update public.hunts        set property_id = p_target where property_id = p_source;
  update public.gps_marks    set property_id = p_target where property_id = p_source;
  update public.covey_counts set property_id = p_target where property_id = p_source;
  update public.dog_tracks   set property_id = p_target where property_id = p_source;
  update public.support_tickets  set property_id = p_target where property_id = p_source;
  update public.client_events    set property_id = p_target where property_id = p_source;
  update public.admin_access_log set property_id = p_target where property_id = p_source;

  -- People on the source join the farm (keeping their farm role if they already have one).
  insert into public.property_members (property_id, user_id, role)
  select p_target, m.user_id, m.role from public.property_members m where m.property_id = p_source
  on conflict (property_id, user_id) do nothing;
  insert into public.property_invites (property_id, email, role, invited_by)
  select p_target, i.email, i.role, i.invited_by from public.property_invites i where i.property_id = p_source
  on conflict (property_id, email) do nothing;

  -- Everything has moved: remove the now-empty source property.
  delete from public.properties where id = p_source;
end;
$$;

revoke all on function public.merge_properties(uuid, uuid) from public;
grant execute on function public.merge_properties(uuid, uuid) to authenticated;

-- Is a point inside a ring of [lng, lat] pairs? (Outer ring only; enough to place marks and counts.)
create or replace function public.point_in_ring(p_lat double precision, p_lng double precision, p_ring jsonb)
returns boolean
language plpgsql immutable
as $$
declare
  n int := coalesce(jsonb_array_length(p_ring), 0);
  i int;
  j int;
  xi double precision; yi double precision; xj double precision; yj double precision;
  inside boolean := false;
begin
  if n < 3 or p_lat is null or p_lng is null then
    return false;
  end if;
  j := n - 1;
  for i in 0 .. n - 1 loop
    xi := (p_ring->i->>0)::double precision; yi := (p_ring->i->>1)::double precision;
    xj := (p_ring->j->>0)::double precision; yj := (p_ring->j->>1)::double precision;
    if ((yi > p_lat) <> (yj > p_lat)) and (p_lng < (xj - xi) * (p_lat - yi) / (yj - yi) + xi) then
      inside := not inside;
    end if;
    j := i;
  end loop;
  return inside;
end;
$$;

-- Break a parcel off into its own property. The caller (an owner of the farm) owns the new
-- property and can then invite the new owner and hand it over (transfer_ownership). Moves the
-- parcel's courses (p_courses = the courses the app shows on that parcel, plus any linked to it),
-- the hunts on those courses with their dog runs and Garmin tracks, and the marks, scouting and
-- covey counts on those courses or inside the parcel's outline. Dogs stay with their owner (the
-- farm); see the policy below. Returns the new property id.
create or replace function public.split_parcel(p_property uuid, p_parcel text, p_name text, p_courses uuid[] default '{}')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_farm    public.properties;
  v_shape   jsonb;
  v_idx     int;
  v_ring    jsonb;
  v_new     uuid;
  v_lat     double precision;
  v_lng     double precision;
  v_courses uuid[];
  v_hunts   uuid[];
begin
  if not public.is_owner(p_property) then
    raise exception 'Only an owner of the farm can split off a parcel';
  end if;
  select * into v_farm from public.properties where id = p_property for update;
  select e, (ord - 1)::int into v_shape, v_idx
    from jsonb_array_elements(coalesce(v_farm.boundary, '[]'::jsonb)) with ordinality t(e, ord)
   where e->>'id' = p_parcel or (e->>'id' is null and e->>'name' = p_parcel)
   limit 1;
  if v_shape is null then
    raise exception 'Parcel not found';
  end if;
  v_ring := v_shape->'rings'->0;
  select avg((p->>1)::double precision), avg((p->>0)::double precision) into v_lat, v_lng
    from jsonb_array_elements(coalesce(v_ring, '[]'::jsonb)) p;

  insert into public.properties (name, lat, lng, owner_id, boundary, hunting_season)
  values (
    coalesce(nullif(trim(p_name), ''), v_shape->>'name', v_farm.name),
    coalesce(v_lat, v_farm.lat),
    coalesce(v_lng, v_farm.lng),
    auth.uid(),
    case when coalesce(jsonb_array_length(v_ring), 0) > 0 then jsonb_build_array(v_shape) else null end,
    v_farm.hunting_season
  )
  returning id into v_new;

  update public.courses
     set property_id = v_new, parcel_id = null
   where property_id = p_property
     and (id = any(p_courses) or parcel_id = p_parcel or parcel_id = v_shape->>'id' or parcel_id = v_shape->>'name');
  select coalesce(array_agg(id), '{}') into v_courses from public.courses where property_id = v_new;

  with moved as (
    update public.hunts set property_id = v_new
     where property_id = p_property and course_id = any(v_courses)
    returning id
  )
  select coalesce(array_agg(id), '{}') into v_hunts from moved;

  update public.gps_marks set property_id = v_new
   where property_id = p_property
     and (course_id = any(v_courses) or hunt_id = any(v_hunts) or public.point_in_ring(lat, lng, v_ring));
  update public.covey_counts set property_id = v_new
   where property_id = p_property and (course_id = any(v_courses) or public.point_in_ring(lat, lng, v_ring));
  update public.dog_tracks set property_id = v_new where property_id = p_property and hunt_id = any(v_hunts);

  -- Dogs are not moved or copied: a dog belongs to its owner/kennel, not the land. Moved hunts keep
  -- pointing at the same dog (one career record); the new property's team can see those dogs
  -- through the "dogs that hunted here" policy below.

  -- The parcel is no longer part of the farm.
  update public.properties
     set boundary = (
       select case when count(*) = 0 then null else jsonb_agg(e order by ord) end
         from jsonb_array_elements(boundary) with ordinality t(e, ord)
        where (ord - 1)::int <> v_idx)
   where id = p_property;

  return v_new;
end;
$$;

-- Dogs belong to their owner, not the land: anyone on a property can see the dogs that have hunted
-- there (guest dogs, or the farm's dogs on a parcel that was split off), so hunt history keeps names.
drop policy if exists "members read dogs that hunted their property" on public.dogs;
create policy "members read dogs that hunted their property" on public.dogs
  for select using (exists (
    select 1 from public.dog_runs r join public.hunts h on h.id = r.hunt_id
     where r.dog_id = dogs.id and public.is_member(h.property_id)));

revoke all on function public.split_parcel(uuid, text, text, uuid[]) from public;
grant execute on function public.split_parcel(uuid, text, text, uuid[]) to authenticated;
notify pgrst, 'reload schema';
