-- Command center → delete test or dummy accounts. Platform admins only (checked here, in the database).
-- Never deletes the caller or another platform admin. Each delete is logged in admin_access_log first.
--
-- admin_delete_property: removes one place and everything recorded on it (courses, hunts, marks,
--   counts, tracks, habitat work, team, invites), plus its home kennel if nothing else uses it.
-- admin_delete_user: removes a person's sign-in, the places they own (as above), their memberships,
--   invites and waitlist row, and kennels nobody else belongs to.

create or replace function public.admin_delete_property(p_property uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prop record;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can delete accounts' using errcode = '42501';
  end if;
  select id, name, kennel_id, owner_id into v_prop from public.properties where id = p_property;
  if not found then
    return jsonb_build_object('deleted', false, 'reason', 'not found');
  end if;
  insert into public.admin_access_log (admin_id, action, property_id, detail)
  values (auth.uid(), 'delete property', null, jsonb_build_object('property_id', v_prop.id, 'name', v_prop.name, 'owner_id', v_prop.owner_id));
  delete from public.properties where id = p_property;
  -- Its home kennel, if no other place uses it and it has no dogs left.
  if v_prop.kennel_id is not null
     and not exists (select 1 from public.properties where kennel_id = v_prop.kennel_id)
     and not exists (select 1 from public.dogs where kennel_id = v_prop.kennel_id) then
    delete from public.kennels where id = v_prop.kennel_id;
  end if;
  return jsonb_build_object('deleted', true, 'name', v_prop.name);
end $$;

create or replace function public.admin_delete_user(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text;
  v_props text[];
  v_kennels uuid[];
  r record;
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can delete accounts' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'You can''t delete your own account here' using errcode = '42501';
  end if;
  if exists (select 1 from public.platform_admins where user_id = p_user) then
    raise exception 'That person is a platform admin. Remove them as an admin first (SQL editor).' using errcode = '42501';
  end if;
  select email into v_email from auth.users where id = p_user;
  if v_email is null then
    return jsonb_build_object('deleted', false, 'reason', 'not found');
  end if;
  select coalesce(array_agg(name order by name), '{}') into v_props from public.properties where owner_id = p_user;
  select coalesce(array_agg(kennel_id), '{}') into v_kennels from public.kennel_members where user_id = p_user;
  insert into public.admin_access_log (admin_id, action, detail)
  values (auth.uid(), 'delete user', jsonb_build_object('user_id', p_user, 'email', v_email, 'properties', to_jsonb(v_props)));

  -- The places they own, one at a time so home kennels are tidied too.
  for r in select id from public.properties where owner_id = p_user loop
    perform public.admin_delete_property(r.id);
  end loop;
  delete from public.property_invites where lower(email) = lower(v_email);
  delete from public.waitlist where lower(email) = lower(v_email);
  -- The sign-in itself (memberships, kennel memberships and sessions go with it).
  delete from auth.users where id = p_user;
  -- Kennels nobody belongs to any more, with their dogs.
  delete from public.dogs where kennel_id = any (v_kennels)
    and kennel_id not in (select kennel_id from public.kennel_members)
    and kennel_id not in (select kennel_id from public.properties where kennel_id is not null);
  delete from public.kennels where id = any (v_kennels)
    and id not in (select kennel_id from public.kennel_members)
    and id not in (select kennel_id from public.properties where kennel_id is not null);
  return jsonb_build_object('deleted', true, 'email', v_email, 'properties', to_jsonb(v_props));
end $$;

revoke all on function public.admin_delete_property(uuid) from public, anon;
revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_property(uuid) to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;
notify pgrst, 'reload schema';
