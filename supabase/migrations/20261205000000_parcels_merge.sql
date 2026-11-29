-- Farms with parcels: a property (the farm) holds named parcels in properties.boundary
-- ([{ id, name, status, rings }]); each course can name its parcel. merge_properties folds a
-- second property (e.g. a parcel first set up on its own) into the farm.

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
notify pgrst, 'reload schema';
