-- Support access: a platform admin can help an account from inside the app.
--   * View as (read only) needs nothing new: admins can already read every property and can't write.
--   * Support access lets an admin make changes for a property as a temporary manager. The admin turns
--     it on from the command center; the owner and managers see it on Home and in Manage → Team and can
--     end it at any time. It ends by itself (7 days by default). Every start and end is logged.
-- The admin is never added to the team: member_role() treats an active support session as 'manager',
-- so every existing policy (is_member / is_manager) applies, and owner-only actions (delete property,
-- transfer ownership, combine properties) stay with the owner.

create table if not exists public.support_sessions (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  admin_id    uuid not null references auth.users (id) on delete cascade,
  reason      text check (char_length(reason) <= 500),
  started_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  ended_at    timestamptz,
  ended_by    uuid references auth.users (id) on delete set null
);
create index if not exists support_sessions_property on public.support_sessions (property_id, expires_at);
alter table public.support_sessions enable row level security;

-- Active session for the caller on this property (admins only; security definer so policies don't recurse).
create or replace function public.support_role(p_property uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select 'manager'::text
  where exists (
    select 1 from public.support_sessions s
    where s.property_id = p_property and s.admin_id = auth.uid()
      and s.ended_at is null and s.expires_at > now())
    and public.is_platform_admin()
$$;

-- Real membership first; otherwise an active support session counts as manager.
create or replace function public.member_role(p_property uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select role from public.property_members where property_id = p_property and user_id = auth.uid() limit 1),
    public.support_role(p_property))
$$;

-- The property's own owners and managers (not support) see its sessions; admins see all.
create or replace function public.is_real_manager(p_property uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.property_members
                 where property_id = p_property and user_id = auth.uid() and role in ('owner', 'manager'))
$$;

drop policy if exists "managers and admins read support sessions" on public.support_sessions;
create policy "managers and admins read support sessions" on public.support_sessions
  for select using (public.is_real_manager(property_id) or public.is_platform_admin());
grant select on public.support_sessions to authenticated;

-- Start (or extend) support access. Returns who to tell: the owner's email and name.
create or replace function public.admin_start_support(p_property uuid, p_reason text default null, p_days int default 7)
returns table (session_id uuid, expires_at timestamptz, property_name text, owner_email text, owner_name text)
language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid;
  v_until timestamptz := now() + make_interval(days => least(greatest(coalesce(p_days, 7), 1), 30));
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can turn on support access';
  end if;
  if not exists (select 1 from public.properties where id = p_property) then
    raise exception 'Property not found';
  end if;
  update public.support_sessions s set ended_at = now(), ended_by = auth.uid()
    where s.property_id = p_property and s.admin_id = auth.uid() and s.ended_at is null;
  insert into public.support_sessions (property_id, admin_id, reason, expires_at)
    values (p_property, auth.uid(), nullif(trim(coalesce(p_reason, '')), ''), v_until)
    returning id into v_id;
  insert into public.admin_access_log (admin_id, action, property_id, detail)
    values (auth.uid(), 'start support access', p_property,
            jsonb_build_object('session', v_id, 'until', v_until, 'reason', p_reason));
  return query
    select v_id, v_until, p.name::text, u.email::text,
           coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1))::text
    from public.properties p left join auth.users u on u.id = p.owner_id
    where p.id = p_property;
end;
$$;

-- End support access: the admin who holds it, or the property's own owner or manager.
create or replace function public.end_support(p_session uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v public.support_sessions;
begin
  select * into v from public.support_sessions where id = p_session;
  if v.id is null then raise exception 'Support session not found'; end if;
  if not (v.admin_id = auth.uid() or public.is_real_manager(v.property_id) or public.is_platform_admin()) then
    raise exception 'Only the property''s owner or manager can end support access';
  end if;
  if v.ended_at is not null then return; end if;
  update public.support_sessions set ended_at = now(), ended_by = auth.uid() where id = p_session;
  if public.is_platform_admin() then
    insert into public.admin_access_log (admin_id, action, property_id, detail)
      values (auth.uid(), 'end support access', v.property_id, jsonb_build_object('session', p_session));
  end if;
end;
$$;

revoke all on function public.support_role(uuid), public.is_real_manager(uuid),
  public.admin_start_support(uuid, text, int), public.end_support(uuid) from public;
grant execute on function public.support_role(uuid), public.is_real_manager(uuid),
  public.admin_start_support(uuid, text, int), public.end_support(uuid) to authenticated;

notify pgrst, 'reload schema';
