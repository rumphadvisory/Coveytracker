-- Command center tools: mark waitlist signups as invited.
alter table public.waitlist add column if not exists invited_at timestamptz;
create policy "platform admins update waitlist" on public.waitlist
  for update using (public.is_platform_admin()) with check (public.is_platform_admin());
grant update on public.waitlist to authenticated;
notify pgrst, 'reload schema';
