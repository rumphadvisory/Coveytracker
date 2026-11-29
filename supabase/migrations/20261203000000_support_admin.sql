-- Help & support, trouble signals, and the platform-admin foundation for the command center.
--
-- Platform admins (Rumph Advisory staff) can read every property's data for support, platform
-- improvement and research. Admins are added only from the Supabase SQL editor; no app path can
-- grant it. What admins open in the command center is written to admin_access_log.

-- ---------------------------------------------------------------------------
-- Platform admins
-- ---------------------------------------------------------------------------
create table if not exists public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       text not null default 'admin' check (role in ('admin', 'support', 'research')),
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;

create or replace function public.is_platform_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;
grant execute on function public.is_platform_admin() to authenticated;

-- Admins can see who the admins are; nobody can add or change admins through the API.
create policy "admins read admins" on public.platform_admins
  for select using (public.is_platform_admin());
grant select on public.platform_admins to authenticated;

-- ---------------------------------------------------------------------------
-- Support tickets ("Questions? Connect with us")
-- ---------------------------------------------------------------------------
create table if not exists public.support_tickets (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid references auth.users (id) on delete set null default auth.uid(),
  name        text check (char_length(name) <= 200),
  email       text not null check (char_length(email) between 3 and 320),
  property_id uuid references public.properties (id) on delete set null,
  topic       text not null default 'question'
                check (topic in ('question', 'problem', 'idea', 'account', 'research', 'other')),
  message     text not null check (char_length(message) between 1 and 5000),
  page        text check (char_length(page) <= 500),
  device      text check (char_length(device) <= 500),
  status      text not null default 'new' check (status in ('new', 'open', 'answered', 'closed')),
  admin_notes text
);
alter table public.support_tickets enable row level security;

-- Anyone (signed in or not) can send a question; they can't set status or notes, or post as someone else.
create policy "anyone can send a question" on public.support_tickets
  for insert to anon, authenticated
  with check (status = 'new' and admin_notes is null and (user_id is null or user_id = auth.uid()));
create policy "senders and admins read tickets" on public.support_tickets
  for select using (public.is_platform_admin() or (user_id is not null and user_id = auth.uid()));
create policy "admins update tickets" on public.support_tickets
  for update using (public.is_platform_admin()) with check (public.is_platform_admin());

grant usage on schema public to anon;
grant insert on public.support_tickets to anon, authenticated;
grant select, update on public.support_tickets to authenticated;

-- ---------------------------------------------------------------------------
-- Trouble signals from the app (errors, stuck uploads, failed sign-ins, setup drop-offs)
-- ---------------------------------------------------------------------------
create table if not exists public.client_events (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid references auth.users (id) on delete set null default auth.uid(),
  property_id uuid references public.properties (id) on delete set null,
  kind        text not null check (kind in ('error', 'stuck_upload', 'auth_failed', 'setup', 'offline')),
  message     text check (char_length(message) <= 2000),
  page        text check (char_length(page) <= 500),
  device      text check (char_length(device) <= 500),
  detail      jsonb
);
alter table public.client_events enable row level security;
create index if not exists client_events_created on public.client_events (created_at desc);

create policy "app can report events" on public.client_events
  for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());
create policy "admins read events" on public.client_events
  for select using (public.is_platform_admin());

grant insert on public.client_events to anon, authenticated;
grant select on public.client_events to authenticated;

-- ---------------------------------------------------------------------------
-- Admin access log
-- ---------------------------------------------------------------------------
create table if not exists public.admin_access_log (
  id          uuid primary key default gen_random_uuid(),
  at          timestamptz not null default now(),
  admin_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  action      text not null check (char_length(action) <= 200),
  property_id uuid references public.properties (id) on delete set null,
  detail      jsonb
);
alter table public.admin_access_log enable row level security;
create policy "admins write the log" on public.admin_access_log
  for insert with check (public.is_platform_admin() and admin_id = auth.uid());
create policy "admins read the log" on public.admin_access_log
  for select using (public.is_platform_admin());
grant select, insert on public.admin_access_log to authenticated;

-- ---------------------------------------------------------------------------
-- Admins can read every property's data (adds to the existing member policies)
-- ---------------------------------------------------------------------------
create policy "platform admins read properties" on public.properties for select using (public.is_platform_admin());
create policy "platform admins read members" on public.property_members for select using (public.is_platform_admin());
create policy "platform admins read invites" on public.property_invites for select using (public.is_platform_admin());
create policy "platform admins read dogs" on public.dogs for select using (public.is_platform_admin());
create policy "platform admins read courses" on public.courses for select using (public.is_platform_admin());
create policy "platform admins read hunts" on public.hunts for select using (public.is_platform_admin());
create policy "platform admins read dog runs" on public.dog_runs for select using (public.is_platform_admin());
create policy "platform admins read marks" on public.gps_marks for select using (public.is_platform_admin());
create policy "platform admins read counts" on public.covey_counts for select using (public.is_platform_admin());
create policy "platform admins read dog tracks" on public.dog_tracks for select using (public.is_platform_admin());
create policy "platform admins read waitlist" on public.waitlist for select using (public.is_platform_admin());
grant select on public.waitlist to authenticated;

-- Users (emails, sign-up and last sign-in) for the command center; admins only.
create or replace function public.admin_users()
returns table (id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = public, auth
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Admins only';
  end if;
  return query select u.id, u.email::text, u.created_at, u.last_sign_in_at from auth.users u order by u.created_at desc;
end;
$$;
revoke all on function public.admin_users() from public;
grant execute on function public.admin_users() to authenticated;

notify pgrst, 'reload schema';
