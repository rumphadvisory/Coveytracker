-- Pipeline alerts (Command center → Activity, plus an email to the admin within ~5 minutes).
-- Triggers write one row per thing worth acting on: a beta signup, a question, a shared story, a new place,
-- an account created (sign-in code asked for), a first sign-in, and app trouble (deduped per person per day).
-- The admin-alerts edge function (every 5 minutes via pg_cron) emails the rows not emailed yet in one
-- message with action links, and adds "asked for a code but hasn't signed in" alerts after 30 minutes.
-- Every trigger swallows its own errors: an alert must never block a signup or a save.
create table if not exists public.admin_alerts (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('signup','question','story','place','account','first_signin','stuck_signin','trouble')),
  title      text not null check (char_length(title) <= 300),
  body       text check (char_length(body) <= 2000),
  email      text,
  link       text,
  ref        text,
  created_at timestamptz not null default now(),
  emailed_at timestamptz,
  seen_at    timestamptz
);
create index if not exists admin_alerts_created on public.admin_alerts (created_at desc);
create index if not exists admin_alerts_unsent on public.admin_alerts (created_at) where emailed_at is null;
create unique index if not exists admin_alerts_ref on public.admin_alerts (kind, ref);
alter table public.admin_alerts enable row level security;
drop policy if exists "admins read alerts" on public.admin_alerts;
create policy "admins read alerts" on public.admin_alerts for select using (public.is_platform_admin());
drop policy if exists "admins update alerts" on public.admin_alerts;
create policy "admins update alerts" on public.admin_alerts for update
  using (public.is_platform_admin()) with check (public.is_platform_admin());
grant select, update on public.admin_alerts to authenticated;
grant all on public.admin_alerts to service_role;

alter table public.coaching_settings add column if not exists alerts_on boolean not null default true;
alter table public.coaching_settings add column if not exists alerts_to text check (char_length(alerts_to) <= 200);

create or replace function public.add_admin_alert(p_kind text, p_title text, p_body text, p_email text, p_link text, p_ref text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.admin_alerts (kind, title, body, email, link, ref)
  values (p_kind, left(p_title, 300), left(p_body, 2000), p_email, p_link, p_ref)
  on conflict do nothing;
exception when others then
  null;
end $$;
revoke all on function public.add_admin_alert(text, text, text, text, text, text) from public, anon, authenticated;

-- Beta signups / waitlist.
create or replace function public.alert_waitlist() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.add_admin_alert('signup',
    'New beta signup: ' || coalesce(nullif(new.name, ''), new.email),
    concat_ws(E'\n',
      nullif(concat_ws(' · ', nullif(new.property_name, ''), nullif(new.state, ''), case when new.acres is not null then new.acres::text || ' ac' end), ''),
      case when nullif(new.role, '') is not null then 'Role: ' || new.role end,
      case when nullif(new.heard_from, '') is not null then 'Heard from: ' || new.heard_from end,
      case when nullif(to_jsonb(new)->>'source', '') is not null then 'Came in through: ' || (to_jsonb(new)->>'source') end),
    new.email, '/admin?tab=waitlist', 'waitlist:' || new.id::text);
  return new;
exception when others then return new;
end $$;
drop trigger if exists admin_alert_waitlist on public.waitlist;
create trigger admin_alert_waitlist after insert on public.waitlist for each row execute function public.alert_waitlist();

-- Questions and feedback.
create or replace function public.alert_ticket() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.add_admin_alert('question',
    initcap(coalesce(nullif(new.topic, ''), 'question')) || ' from ' || coalesce(nullif(new.name, ''), new.email, 'someone'),
    concat_ws(E'\n', left(new.message, 1200), case when nullif(new.page, '') is not null then 'Page: ' || new.page end),
    new.email, '/admin?tab=questions', 'ticket:' || new.id::text);
  return new;
exception when others then return new;
end $$;
drop trigger if exists admin_alert_ticket on public.support_tickets;
create trigger admin_alert_ticket after insert on public.support_tickets for each row execute function public.alert_ticket();

-- Shared field stories.
create or replace function public.alert_story() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.add_admin_alert('story',
    'New story to review' || case when nullif(new.state, '') is not null then ' (' || new.state || ')' else '' end,
    left(new.caption, 600),
    (select email from auth.users where id = new.user_id), '/admin?tab=stories', 'story:' || new.id::text);
  return new;
exception when others then return new;
end $$;
drop trigger if exists admin_alert_story on public.field_stories;
create trigger admin_alert_story after insert on public.field_stories for each row execute function public.alert_story();

-- A new place (onboarding finished its first step).
create or replace function public.alert_place() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.add_admin_alert('place',
    'New place: ' || new.name,
    'Set up by ' || coalesce((select email from auth.users where id = new.owner_id), 'unknown'),
    (select email from auth.users where id = new.owner_id), '/admin?tab=accounts&account=' || new.id::text, 'place:' || new.id::text);
  return new;
exception when others then return new;
end $$;
drop trigger if exists admin_alert_place on public.properties;
create trigger admin_alert_place after insert on public.properties for each row execute function public.alert_place();

-- Accounts: created (a sign-in code was asked for) and first sign-in (the code was entered).
create or replace function public.alert_auth_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.add_admin_alert('account', 'Account created: ' || coalesce(new.email, 'no email'),
      'Asked for a sign-in code. You''ll get another note when they sign in, or if they haven''t within 30 minutes.',
      new.email, '/admin?tab=users', 'account:' || new.id::text);
  elsif old.last_sign_in_at is null and new.last_sign_in_at is not null then
    perform public.add_admin_alert('first_signin', 'First sign-in: ' || coalesce(new.email, 'no email'),
      'They''re in. Next step for them: create their place and outline it.',
      new.email, '/admin?tab=users', 'first_signin:' || new.id::text);
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists admin_alert_auth_user on auth.users;
create trigger admin_alert_auth_user after insert or update of last_sign_in_at on auth.users
  for each row execute function public.alert_auth_user();

-- Trouble: errors, stuck uploads, failed sign-ins. One alert per person and kind per day.
create or replace function public.alert_trouble() returns trigger language plpgsql security definer set search_path = public as $$
declare who text;
begin
  if new.kind not in ('error', 'stuck_upload', 'auth_failed') then return new; end if;
  who := coalesce((select email from auth.users where id = new.user_id), 'signed-out visitor');
  perform public.add_admin_alert('trouble',
    case new.kind when 'error' then 'App error' when 'stuck_upload' then 'Upload stuck' else 'Sign-in failed' end || ' · ' || who,
    concat_ws(E'\n', left(new.message, 600), case when nullif(new.page, '') is not null then 'Page: ' || new.page end),
    case when new.user_id is not null then who end, '/admin?tab=trouble',
    'trouble:' || coalesce(new.user_id::text, coalesce(new.device, 'anon')) || ':' || new.kind || ':' || (now() at time zone 'America/New_York')::date::text);
  return new;
exception when others then return new;
end $$;
drop trigger if exists admin_alert_trouble on public.client_events;
create trigger admin_alert_trouble after insert on public.client_events for each row execute function public.alert_trouble();

-- Every 5 minutes: email whatever is new (the function does nothing when there's nothing to send).
select cron.unschedule('admin-alerts') where exists (select 1 from cron.job where jobname = 'admin-alerts');
select cron.schedule(
  'admin-alerts',
  '*/5 * * * *',
  $job$
  select net.http_post(
    url := 'https://wzmpsbowyiktsncavkly.supabase.co/functions/v1/admin-alerts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'coaching_cron_secret')
    ),
    body := '{"source":"cron"}'::jsonb,
    timeout_milliseconds := 30000
  );
  $job$
);

-- Backfill: anyone who asked for a code in the last 3 days and hasn't signed in yet.
insert into public.admin_alerts (kind, title, body, email, link, ref, created_at)
select 'stuck_signin', 'Hasn''t signed in yet: ' || u.email,
  'Asked for a sign-in code ' || to_char(u.created_at at time zone 'America/New_York', 'Mon DD at HH12:MI AM') || ' ET and never entered it.',
  u.email, '/admin?tab=users', 'stuck_signin:' || u.id::text, now()
from auth.users u
where u.last_sign_in_at is null and u.created_at > now() - interval '3 days' and u.email is not null
on conflict do nothing;

notify pgrst, 'reload schema';
