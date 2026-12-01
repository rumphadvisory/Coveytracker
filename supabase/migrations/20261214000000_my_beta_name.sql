-- The signed-in person's own name from the beta sign-up (waitlist), so a hunter's kennel can be named
-- after them ("Rumph Kennel") instead of after the first place they add. Returns only the caller's
-- own row (matched on the email they signed in with); nothing about anyone else.
create or replace function public.my_beta_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nullif(trim(name), '')
  from public.waitlist
  where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  order by invited_at desc nulls last, created_at desc
  limit 1
$$;
revoke all on function public.my_beta_name() from public, anon;
grant execute on function public.my_beta_name() to authenticated;
notify pgrst, 'reload schema';
