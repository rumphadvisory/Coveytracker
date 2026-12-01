-- Waitlist: hunters on public land, leases or guest spots can sign up for the beta (Hunter mode).
alter table public.waitlist drop constraint if exists waitlist_role_check;
alter table public.waitlist add constraint waitlist_role_check
  check (role in ('owner', 'manager', 'dog_man', 'hunter', 'other'));
notify pgrst, 'reload schema';
