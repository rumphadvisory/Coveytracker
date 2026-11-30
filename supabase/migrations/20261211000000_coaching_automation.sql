-- Automatic coaching emails (Command center → Coaching → Automatic emails).
-- A daily job calls the coaching-run edge function, which emails the setup reminders that are due
-- (sign in, outline, courses and dogs, first use) through Resend and sends the admin a summary.
-- Check-ins (day 14, day 30) and quiet notes stay personal: the admin sends those by hand.
--
-- One settings row, readable and editable by platform admins only.
create table if not exists public.coaching_settings (
  id          int primary key default 1 check (id = 1),
  auto_send   boolean not null default false,
  -- The admin who turned it on: automatic touches are logged under them.
  enabled_by  uuid references auth.users (id) on delete set null,
  digest_to   text check (char_length(digest_to) <= 200),
  last_run_at timestamptz,
  last_run    jsonb,
  updated_at  timestamptz not null default now()
);
insert into public.coaching_settings (id) values (1) on conflict (id) do nothing;
alter table public.coaching_settings enable row level security;
drop policy if exists "admins read coaching settings" on public.coaching_settings;
create policy "admins read coaching settings" on public.coaching_settings for select using (public.is_platform_admin());
drop policy if exists "admins change coaching settings" on public.coaching_settings;
create policy "admins change coaching settings" on public.coaching_settings for update
  using (public.is_platform_admin()) with check (public.is_platform_admin());
grant select, update on public.coaching_settings to authenticated;

-- Daily at 13:20 UTC (8:20 AM Eastern, 7:20 AM Central): call the edge function with a shared secret.
-- The secret lives in Vault; copy the same value into the function's secrets as CRON_SECRET.
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'coaching_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'coaching_cron_secret');
  end if;
end $$;

select cron.unschedule('coaching-daily') where exists (select 1 from cron.job where jobname = 'coaching-daily');
select cron.schedule(
  'coaching-daily',
  '20 13 * * *',
  $job$
  select net.http_post(
    url := 'https://wzmpsbowyiktsncavkly.supabase.co/functions/v1/coaching-run',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'coaching_cron_secret')
    ),
    body := '{"source":"cron"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$
);

notify pgrst, 'reload schema';
