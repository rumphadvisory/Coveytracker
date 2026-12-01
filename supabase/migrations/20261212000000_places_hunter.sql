-- Places and species: the core for more than one kind of user and, later, more than one species.
--
-- A "property" row is now a place with a kind:
--   property     land you own or manage (everything CoveyTracker did before; the default)
--   public_land  a WMA, national forest or other public area you hunt (hunter mode)
--   lease        a lease, a friend's land or a guest spot (hunter mode)
--   preserve     a licensed shooting preserve (reserved for preserve reporting)
-- Hunter places are as private as any property: only the person who added them and the people they
-- invite (their hunting group) can see them, through the existing membership policies.
--
-- Marks, hunts and covey counts carry a species, so future modules (doves, waterfowl) can share the
-- same tables. Everything recorded so far is quail.

alter table public.properties add column if not exists kind text not null default 'property';
alter table public.properties drop constraint if exists properties_kind_check;
alter table public.properties add constraint properties_kind_check
  check (kind in ('property', 'public_land', 'lease', 'preserve'));

alter table public.gps_marks add column if not exists species text not null default 'quail';
alter table public.hunts add column if not exists species text not null default 'quail';
alter table public.covey_counts add column if not exists species text not null default 'quail';

notify pgrst, 'reload schema';
