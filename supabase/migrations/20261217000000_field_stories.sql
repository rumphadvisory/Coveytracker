-- Share with CoveyTracker: testers send a photo and a line about something they saw while scouting or
-- hunting, for CoveyTracker's Instagram and Facebook. Credited as "CoveyTracker member in <State>" unless
-- they ask to be tagged with their own handle. No coordinates or place names are stored or posted.
create table if not exists public.field_stories (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  property_id  uuid references public.properties (id) on delete set null,  -- for support only; never posted
  kind         text not null default 'other' check (kind in ('covey', 'scout', 'hunt', 'dog', 'other')),
  caption      text not null check (char_length(caption) between 1 and 600),
  photo_path   text check (char_length(photo_path) <= 300),     -- in the private field-stories bucket
  state        text check (char_length(state) <= 2),            -- two-letter state; the only place shown
  tag_me       boolean not null default false,
  instagram    text check (instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  facebook     text check (facebook ~ '^[A-Za-z0-9.]{1,50}$'),
  consent      boolean not null check (consent),                -- they agreed to it being posted
  status       text not null default 'new' check (status in ('new', 'approved', 'posted', 'declined')),
  admin_notes  text check (char_length(admin_notes) <= 1000),
  created_at   timestamptz not null default now(),
  posted_at    timestamptz,
  check (not tag_me or instagram is not null or facebook is not null)
);
create index if not exists field_stories_status on public.field_stories (status, created_at desc);
alter table public.field_stories enable row level security;
drop policy if exists "share own story" on public.field_stories;
create policy "share own story" on public.field_stories for insert
  with check (user_id = auth.uid() and status = 'new' and (property_id is null or public.is_member(property_id)));
drop policy if exists "read own story or admin" on public.field_stories;
create policy "read own story or admin" on public.field_stories for select
  using (user_id = auth.uid() or public.is_platform_admin());
drop policy if exists "admins review stories" on public.field_stories;
create policy "admins review stories" on public.field_stories for update
  using (public.is_platform_admin()) with check (public.is_platform_admin());
drop policy if exists "withdraw own new story" on public.field_stories;
create policy "withdraw own new story" on public.field_stories for delete
  using ((user_id = auth.uid() and status = 'new') or public.is_platform_admin());
revoke all on public.field_stories from anon;
grant select, insert, delete on public.field_stories to authenticated;
grant update (status, admin_notes, posted_at) on public.field_stories to authenticated;

-- Photos: a private bucket. People upload into their own folder (<user id>/...); only they and admins can
-- read them (admins through short-lived signed links in the Command center).
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('field-stories', 'field-stories', false, 8388608, array['image/jpeg'])
    on conflict (id) do nothing;
    drop policy if exists "field stories upload own" on storage.objects;
    create policy "field stories upload own" on storage.objects for insert to authenticated
      with check (bucket_id = 'field-stories' and (storage.foldername(name))[1] = auth.uid()::text);
    drop policy if exists "field stories read own or admin" on storage.objects;
    create policy "field stories read own or admin" on storage.objects for select to authenticated
      using (bucket_id = 'field-stories' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_platform_admin()));
    drop policy if exists "field stories delete own or admin" on storage.objects;
    create policy "field stories delete own or admin" on storage.objects for delete to authenticated
      using (bucket_id = 'field-stories' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_platform_admin()));
  end if;
end $$;

notify pgrst, 'reload schema';
