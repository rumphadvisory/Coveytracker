-- Preserve module V1: a bird ledger for licensed shooting preserves.
--   bird_lots         birds bought or raised (supplier, NPIP / invoice numbers for the state's source rules)
--   bird_releases     birds put out (date, species, count, course, band range, GPS spot)
--   preserve_hunters  the hunter register most states require (name, address, license, birds taken)
-- plus properties.preserve (license details). All three belong to the land like habitat work and are
-- written through the app's offline outbox, so ids come from the client.

alter table public.properties add column if not exists preserve jsonb;

create table if not exists public.bird_lots (
  id               uuid primary key default gen_random_uuid(),
  property_id      uuid not null references public.properties (id) on delete cascade,
  received_on      date not null default current_date,
  species          text not null default 'quail' check (char_length(species) <= 40),
  count            int not null check (count between 1 and 100000),
  source           text not null default 'bought' check (source in ('bought', 'raised')),
  supplier         text check (char_length(supplier) <= 160),
  supplier_address text check (char_length(supplier_address) <= 300),
  supplier_phone   text check (char_length(supplier_phone) <= 40),
  supplier_license text check (char_length(supplier_license) <= 80),
  npip_no          text check (char_length(npip_no) <= 80),
  invoice_no       text check (char_length(invoice_no) <= 80),
  cost             numeric check (cost is null or cost between 0 and 10000000),
  losses           int not null default 0 check (losses between 0 and 100000),
  notes            text check (char_length(notes) <= 2000),
  created_by       uuid references auth.users (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now()
);
create index if not exists bird_lots_property on public.bird_lots (property_id, received_on desc);

create table if not exists public.bird_releases (
  id          uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  lot_id      uuid references public.bird_lots (id) on delete set null,
  released_on date not null default current_date,
  released_at timestamptz,
  species     text not null default 'quail' check (char_length(species) <= 40),
  count       int not null check (count between 1 and 10000),
  course_id   uuid references public.courses (id) on delete set null,
  band_from   text check (char_length(band_from) <= 40),
  band_to     text check (char_length(band_to) <= 40),
  lat         double precision,
  lng         double precision,
  notes       text check (char_length(notes) <= 1000),
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists bird_releases_property on public.bird_releases (property_id, released_on desc);

create table if not exists public.preserve_hunters (
  id           uuid primary key default gen_random_uuid(),
  property_id  uuid not null references public.properties (id) on delete cascade,
  hunt_id      uuid references public.hunts (id) on delete set null,
  date         date not null default current_date,
  name         text not null check (char_length(name) between 1 and 120),
  address      text check (char_length(address) <= 300),
  phone        text check (char_length(phone) <= 40),
  license_no   text check (char_length(license_no) <= 60),
  -- state: their own hunting license · preserve: a preserve hunting license · operator: covered by the
  -- operator's blanket/commercial license · exempt: youth, senior or other exemption
  license_kind text not null default 'state' check (license_kind in ('state', 'preserve', 'operator', 'exempt')),
  taken        jsonb not null default '{}'::jsonb,   -- { "quail": 6, "pheasant": 2 }
  guide        text check (char_length(guide) <= 120),
  notes        text check (char_length(notes) <= 1000),
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists preserve_hunters_property on public.preserve_hunters (property_id, date desc);

alter table public.bird_lots enable row level security;
alter table public.bird_releases enable row level security;
alter table public.preserve_hunters enable row level security;

-- Lots and releases: like habitat work (members read and record; managers or the creator change).
do $$
declare t text;
begin
  foreach t in array array['bird_lots', 'bird_releases'] loop
    execute format('drop policy if exists "members read %1$s" on public.%1$s', t);
    execute format('create policy "members read %1$s" on public.%1$s for select using (public.is_member(property_id) or public.is_platform_admin())', t);
    execute format('drop policy if exists "members record %1$s" on public.%1$s', t);
    execute format('create policy "members record %1$s" on public.%1$s for insert with check (public.is_member(property_id))', t);
    execute format('drop policy if exists "managers or creator update %1$s" on public.%1$s', t);
    execute format('create policy "managers or creator update %1$s" on public.%1$s for update using (public.is_manager(property_id) or (created_by = auth.uid() and public.is_member(property_id))) with check (public.is_member(property_id))', t);
    execute format('drop policy if exists "managers or creator delete %1$s" on public.%1$s', t);
    execute format('create policy "managers or creator delete %1$s" on public.%1$s for delete using (public.is_manager(property_id) or (created_by = auth.uid() and public.is_member(property_id)))', t);
  end loop;
end $$;

-- The hunter register holds customers' names and addresses: owners/managers and whoever wrote the row.
drop policy if exists "managers or creator read hunters" on public.preserve_hunters;
create policy "managers or creator read hunters" on public.preserve_hunters for select
  using (public.is_manager(property_id) or (created_by = auth.uid() and public.is_member(property_id)) or public.is_platform_admin());
drop policy if exists "members record hunters" on public.preserve_hunters;
create policy "members record hunters" on public.preserve_hunters for insert with check (public.is_member(property_id));
drop policy if exists "managers or creator update hunters" on public.preserve_hunters;
create policy "managers or creator update hunters" on public.preserve_hunters for update
  using (public.is_manager(property_id) or (created_by = auth.uid() and public.is_member(property_id)))
  with check (public.is_member(property_id));
drop policy if exists "managers or creator delete hunters" on public.preserve_hunters;
create policy "managers or creator delete hunters" on public.preserve_hunters for delete
  using (public.is_manager(property_id) or (created_by = auth.uid() and public.is_member(property_id)));

grant select, insert, update, delete on public.bird_lots, public.bird_releases, public.preserve_hunters to authenticated;
grant all on public.bird_lots, public.bird_releases, public.preserve_hunters to service_role;

-- Combine keeps the bird ledger with the land (same wrapper as habitat work and dove shoots, plus these).
-- Split leaves it on the original place: a preserve license covers the whole tract.
create or replace function public.merge_properties(p_target uuid, p_source uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_target = p_source then
    raise exception 'Choose two different properties';
  end if;
  if not (public.is_owner(p_target) and public.is_owner(p_source)) then
    raise exception 'You must be an owner of both properties';
  end if;
  update public.habitat_work set property_id = p_target where property_id = p_source;
  update public.dove_shoots set property_id = p_target where property_id = p_source;
  update public.bird_lots set property_id = p_target where property_id = p_source;
  update public.bird_releases set property_id = p_target where property_id = p_source;
  update public.preserve_hunters set property_id = p_target where property_id = p_source;
  perform public.merge_properties_inner(p_target, p_source);
end;
$$;
revoke all on function public.merge_properties(uuid, uuid) from public;
grant execute on function public.merge_properties(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
