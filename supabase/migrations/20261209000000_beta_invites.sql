-- Command center → Invite a tester: platform admins invite anyone by email without the waiting list.
-- Records the invite on the waitlist (invited_at), which is what the invite-only sign-up hook checks,
-- and logs it. The branded email itself is sent by the send-invite edge function (Resend).

create or replace function public.admin_invite_tester(p_email text, p_name text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name  text := nullif(trim(coalesce(p_name, '')), '');
begin
  if not public.is_platform_admin() then
    raise exception 'Only platform admins can invite testers';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That email address doesn''t look right';
  end if;
  insert into public.waitlist (name, email, invited_at, heard_from)
  values (coalesce(v_name, split_part(v_email, '@', 1)), v_email, now(), 'Invited from the command center')
  on conflict ((lower(email))) do update
    set invited_at = now(),
        name = coalesce(v_name, public.waitlist.name);
  insert into public.admin_access_log (admin_id, action, detail)
  values (auth.uid(), 'invite tester', jsonb_build_object('email', v_email));
end;
$$;

revoke all on function public.admin_invite_tester(text, text) from public;
grant execute on function public.admin_invite_tester(text, text) to authenticated;

notify pgrst, 'reload schema';
