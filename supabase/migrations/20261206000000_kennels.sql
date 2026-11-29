-- Kennels: dogs belong to a kennel (a farm's kennel or a person's string), not to the land.
-- Birds stay with the property; dogs and everything about them stay with their kennel.
--
--   kennels / kennel_members   who owns and manages a string of dogs
--   properties.kennel_id       the property's home kennel (its "own" dogs)
--   dogs.kennel_id             the dog's kennel (null for a quick-added guest dog)
--   dogs.guest_owner           whose dog a quick-added guest is ("J. Smith")
--   property_guest_dogs        dogs from another kennel brought to hunt a property
--
-- Career stats (all properties combined) are only for the dog's kennel members (dog_career()).
-- A property sees how dogs did on its own ground through its own hunts, as before.

create table if not exists public.kennels (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 120),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.kennel_members (
  kennel_id  uuid not null references public.kennels (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null default 'member' check (role in ('owner', 'manager', 'member')),
  created_at timestamptz not null default now(),
  primary key (kennel_id, user_id)
);
alter table public.kennels enable row level security;
alter table public.kennel_members enable row level security;

create or replace function public.kennel_role(p_kennel uuid)
returns text language sql stable security definer set search_path = public
as $$ select role from public.kennel_members where kennel_id = p_kennel and user_id = auth.uid() $$;
create or replace function public.is_kennel_member(p_kennel uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.kennel_role(p_kennel) is not null $$;
create or replace function public.is_kennel_manager(p_kennel uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.kennel_role(p_kennel) in ('owner', 'manager'), false) $$;
grant execute on function public.kennel_role(uuid), public.is_kennel_member(uuid), public.is_kennel_manager(uuid) to authenticated;

-- Whoever creates a kennel owns it.
create or replace function public.handle_new_kennel()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.created_by is not null then
    insert into public.kennel_members (kennel_id, user_id, role) values (new.id, new.created_by, 'owner')
    on conflict do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists on_kennel_created on public.kennels;
create trigger on_kennel_created after insert on public.kennels for each row execute function public.handle_new_kennel();

alter table public.properties add column if not exists kennel_id uuid references public.kennels (id) on delete set null;
alter table public.dogs add column if not exists kennel_id uuid references public.kennels (id) on delete set null;
alter table public.dogs add column if not exists guest_owner text check (char_length(guest_owner) <= 120);
-- A dog in a personal kennel has no home property.
alter table public.dogs alter column property_id drop not null;

create table if not exists public.property_guest_dogs (
  property_id uuid not null references public.properties (id) on delete cascade,
  dog_id      uuid not null references public.dogs (id) on delete cascade,
  added_by    uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  primary key (property_id, dog_id)
);
alter table public.property_guest_dogs enable row level security;

-- Every property gets a home kennel, named after it; its team's owners and managers run it.
create or replace function public.ensure_property_kennel(p_property uuid)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  v_prop public.properties;
  v_kennel uuid;
begin
  select * into v_prop from public.properties where id = p_property;
  if v_prop.kennel_id is not null then
    return v_prop.kennel_id;
  end if;
  insert into public.kennels (name, created_by) values (v_prop.name || ' kennel', null) returning id into v_kennel;
  insert into public.kennel_members (kennel_id, user_id, role)
  select v_kennel, m.user_id, case m.role when 'owner' then 'owner' when 'manager' then 'manager' else 'member' end
    from public.property_members m where m.property_id = p_property
  on conflict do nothing;
  update public.properties set kennel_id = v_kennel where id = p_property;
  update public.dogs set kennel_id = v_kennel where property_id = p_property and kennel_id is null and guest_owner is null;
  return v_kennel;
end;
$$;

-- Backfill existing properties.
do $$
declare r record;
begin
  for r in select id from public.properties where kennel_id is null loop
    perform public.ensure_property_kennel(r.id);
  end loop;
end $$;

-- New properties get their kennel right after the owner is added.
create or replace function public.handle_new_property()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.property_members (property_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (property_id, user_id) do nothing;
  perform public.ensure_property_kennel(new.id);
  return new;
end;
$$;

-- Owners and managers who join a property help run its home kennel; everyone else is a member.
create or replace function public.sync_property_kennel_member()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_kennel uuid;
begin
  select kennel_id into v_kennel from public.properties where id = new.property_id;
  if v_kennel is not null then
    insert into public.kennel_members (kennel_id, user_id, role)
    values (v_kennel, new.user_id, case new.role when 'owner' then 'owner' when 'manager' then 'manager' else 'member' end)
    on conflict (kennel_id, user_id) do update set role = excluded.role
      where public.kennel_members.role <> 'owner' or excluded.role = 'owner';
  end if;
  return new;
end;
$$;
drop trigger if exists on_property_member_kennel on public.property_members;
create trigger on_property_member_kennel after insert or update of role on public.property_members
  for each row execute function public.sync_property_kennel_member();

-- New dogs added on a property join its home kennel (unless they're a quick-added guest).
create or replace function public.default_dog_kennel()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.kennel_id is null and new.guest_owner is null and new.property_id is not null then
    select kennel_id into new.kennel_id from public.properties where id = new.property_id;
  end if;
  return new;
end;
$$;
drop trigger if exists before_dog_insert_kennel on public.dogs;
create trigger before_dog_insert_kennel before insert on public.dogs for each row execute function public.default_dog_kennel();

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
create policy "members read kennels" on public.kennels for select using (
  public.is_kennel_member(id)
  or exists (select 1 from public.properties p where p.kennel_id = kennels.id and public.is_member(p.id))
  or public.is_platform_admin());
create policy "anyone signed in creates a kennel" on public.kennels for insert to authenticated with check (created_by = auth.uid());
create policy "kennel managers rename" on public.kennels for update using (public.is_kennel_manager(id)) with check (public.is_kennel_manager(id));
create policy "kennel owners delete" on public.kennels for delete using (public.kennel_role(id) = 'owner');

create policy "kennel members read members" on public.kennel_members for select using (public.is_kennel_member(kennel_id) or public.is_platform_admin());
create policy "kennel managers remove members or self leaves" on public.kennel_members for delete
  using (public.is_kennel_manager(kennel_id) or (user_id = auth.uid() and role <> 'owner'));
create policy "kennel managers change roles" on public.kennel_members for update
  using (public.is_kennel_manager(kennel_id)) with check (public.is_kennel_manager(kennel_id));

-- Dogs: visible to their kennel, to the team of any property whose home kennel they're in or
-- that they're a guest on, and (from the parcels migration) to properties they've hunted.
create policy "kennel and roster read dogs" on public.dogs for select using (
  (kennel_id is not null and public.is_kennel_member(kennel_id))
  or exists (select 1 from public.properties p where p.kennel_id = dogs.kennel_id and public.is_member(p.id))
  or exists (select 1 from public.property_guest_dogs g where g.dog_id = dogs.id and public.is_member(g.property_id)));
create policy "kennel managers write dogs" on public.dogs for all
  using (kennel_id is not null and public.is_kennel_manager(kennel_id))
  with check (kennel_id is not null and public.is_kennel_manager(kennel_id));
-- Home-kennel dogs can still be managed by the property's managers (existing "managers write dogs").

create policy "members read guest dogs" on public.property_guest_dogs for select using (public.is_member(property_id));
create policy "kennel members bring their dogs" on public.property_guest_dogs for insert with check (
  public.is_member(property_id)
  and exists (select 1 from public.dogs d where d.id = dog_id and d.kennel_id is not null and public.is_kennel_member(d.kennel_id)));
create policy "property managers or kennel members remove guest dogs" on public.property_guest_dogs for delete using (
  public.is_manager(property_id)
  or exists (select 1 from public.dogs d where d.id = dog_id and d.kennel_id is not null and public.is_kennel_member(d.kennel_id)));

grant select, insert, update, delete on public.kennels, public.kennel_members, public.property_guest_dogs to authenticated;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function public.kennel_member_list(p_kennel uuid)
returns table (user_id uuid, email text, role text)
language plpgsql stable security definer set search_path = public, auth
as $$
begin
  if not public.is_kennel_member(p_kennel) then
    raise exception 'Not a member of this kennel';
  end if;
  return query select m.user_id, u.email::text, m.role from public.kennel_members m join auth.users u on u.id = m.user_id
   where m.kennel_id = p_kennel order by m.role, u.email;
end;
$$;

create or replace function public.add_kennel_member(p_kennel uuid, p_email text, p_role text default 'member')
returns void language plpgsql security definer set search_path = public, auth
as $$
declare v_user uuid;
begin
  if not public.is_kennel_manager(p_kennel) then
    raise exception 'Only kennel owners and managers can add people';
  end if;
  if p_role not in ('manager', 'member') then
    raise exception 'Role must be manager or member';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'No CoveyTracker account with that email yet. Ask them to sign in once, then add them.';
  end if;
  insert into public.kennel_members (kennel_id, user_id, role) values (p_kennel, v_user, p_role)
  on conflict (kennel_id, user_id) do update set role = excluded.role where public.kennel_members.role <> 'owner';
end;
$$;

-- A dog's whole career, every property combined: only for its kennel's people.
create or replace function public.dog_career(p_dog uuid)
returns table (season text, property_name text, hunts bigint, contacts bigint, hours double precision, miles double precision)
language plpgsql stable security definer set search_path = public
as $$
declare v_kennel uuid;
begin
  select kennel_id into v_kennel from public.dogs where id = p_dog;
  if v_kennel is null or not public.is_kennel_member(v_kennel) then
    raise exception 'Career stats are only for the dog''s kennel';
  end if;
  return query
  select h.season, p.name::text,
         count(distinct h.id),
         coalesce(sum(r.contacts), 0)::bigint,
         coalesce(sum(r.hours), 0)::double precision,
         coalesce((select sum(t.distance_m) / 1609.344 from public.dog_tracks t
                    where t.dog_id = p_dog and t.hunt_id in (select h2.id from public.hunts h2 where h2.property_id = p.id and h2.season = h.season)), 0)
    from public.dog_runs r
    join public.hunts h on h.id = r.hunt_id
    join public.properties p on p.id = h.property_id
   where r.dog_id = p_dog
   group by h.season, p.id, p.name
   order by h.season desc, p.name;
end;
$$;

-- Move a dog to another kennel you belong to (sold, given, or moved to a personal string).
-- Its whole record goes with it.
create or replace function public.move_dog(p_dog uuid, p_kennel uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare v_from uuid;
begin
  select kennel_id into v_from from public.dogs where id = p_dog;
  if v_from is null or not public.is_kennel_manager(v_from) then
    raise exception 'Only the dog''s kennel owner or manager can move it';
  end if;
  if not public.is_kennel_member(p_kennel) then
    raise exception 'You can only move a dog to a kennel you belong to';
  end if;
  update public.dogs
     set kennel_id = p_kennel,
         property_id = (select id from public.properties where kennel_id = p_kennel limit 1)
   where id = p_dog;
end;
$$;

revoke all on function public.kennel_member_list(uuid), public.add_kennel_member(uuid, text, text), public.dog_career(uuid), public.move_dog(uuid, uuid), public.ensure_property_kennel(uuid) from public;
grant execute on function public.kennel_member_list(uuid), public.add_kennel_member(uuid, text, text), public.dog_career(uuid), public.move_dog(uuid, uuid) to authenticated;

-- Combining properties: the source's home kennel folds into the farm's kennel (same owner).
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
  -- The source's home kennel folds into the farm's kennel (same owner).
  if v_source.kennel_id is not null and v_target.kennel_id is not null and v_source.kennel_id <> v_target.kennel_id then
    update public.dogs set kennel_id = v_target.kennel_id where kennel_id = v_source.kennel_id;
  end if;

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

  -- Everything has moved: remove the now-empty source property and its (now empty) kennel.
  delete from public.properties where id = p_source;
  if v_source.kennel_id is not null and v_source.kennel_id is distinct from v_target.kennel_id then
    delete from public.kennels where id = v_source.kennel_id;
  end if;
end;
$$;


notify pgrst, 'reload schema';
