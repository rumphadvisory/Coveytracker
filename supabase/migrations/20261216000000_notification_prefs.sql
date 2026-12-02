-- Notification preferences and one-tap unsubscribe.
--
-- notification_prefs: one row per person (created the first time they open Manage → Notifications, or
-- when an email is first sent to them). Each row has a random token for unsubscribe links, which work
-- without signing in. Sign-in codes and invites are not affected by any of these.
create table if not exists public.notification_prefs (
  user_id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  briefing        boolean not null default true,   -- weekly briefing (in season) and monthly note
  coaching        boolean not null default true,   -- setup tips and check-ins
  push            boolean not null default false,  -- push notifications (when built)
  paused_until    date,                             -- nothing until this date ("pause until next season")
  unsubscribed_at timestamptz,                      -- unsubscribed from all email
  token           uuid not null unique default gen_random_uuid(),
  updated_at      timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;
drop policy if exists "own prefs read" on public.notification_prefs;
create policy "own prefs read" on public.notification_prefs for select
  using (user_id = auth.uid() or public.is_platform_admin());
drop policy if exists "own prefs insert" on public.notification_prefs;
create policy "own prefs insert" on public.notification_prefs for insert with check (user_id = auth.uid());
drop policy if exists "own prefs update" on public.notification_prefs;
create policy "own prefs update" on public.notification_prefs for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.notification_prefs from anon, authenticated;
grant select on public.notification_prefs to authenticated;
-- The token is set by the database and never changed from the app.
grant insert (user_id, briefing, coaching, push, paused_until, unsubscribed_at, updated_at) on public.notification_prefs to authenticated;
grant update (briefing, coaching, push, paused_until, unsubscribed_at, updated_at) on public.notification_prefs to authenticated;

-- Invited people who haven't signed up yet can unsubscribe too.
alter table public.waitlist add column if not exists emails_off boolean not null default false;
alter table public.waitlist add column if not exists unsub_token uuid not null default gen_random_uuid();
create unique index if not exists waitlist_unsub_token on public.waitlist (unsub_token);

-- Unsubscribe from a link, signed in or not. scope: 'all' | 'briefing' | 'coaching'.
-- Says only whether it worked; never who the token belongs to.
create or replace function public.unsubscribe_by_token(p_token uuid, p_scope text default 'all')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_scope text := case when p_scope in ('briefing', 'coaching') then p_scope else 'all' end;
begin
  if p_token is null then
    return jsonb_build_object('ok', false);
  end if;
  update public.notification_prefs set
    briefing = case when v_scope in ('all', 'briefing') then false else briefing end,
    coaching = case when v_scope in ('all', 'coaching') then false else coaching end,
    unsubscribed_at = case when v_scope = 'all' then now() else unsubscribed_at end,
    updated_at = now()
  where token = p_token;
  if found then
    return jsonb_build_object('ok', true, 'scope', v_scope);
  end if;
  update public.waitlist set emails_off = true where unsub_token = p_token;
  if found then
    return jsonb_build_object('ok', true, 'scope', 'all');
  end if;
  return jsonb_build_object('ok', false);
end $$;
revoke all on function public.unsubscribe_by_token(uuid, text) from public;
grant execute on function public.unsubscribe_by_token(uuid, text) to anon, authenticated;

-- The business postal address for email footers (CAN-SPAM), set in Command center → Coaching.
alter table public.coaching_settings add column if not exists mailing_address text
  check (char_length(mailing_address) <= 300);

notify pgrst, 'reload schema';
