-- Invite-only accounts. Supabase calls this "Before User Created" auth hook before any new account
-- is made (magic link or 6-digit code). A new email is allowed only if someone invited it:
--   * a property invite (Manage → Team), or
--   * a beta invite from the command center (waitlist row with invited_at set).
-- Existing accounts are never affected. Turn it on in the dashboard:
-- Authentication → Auth Hooks → Before User Created → Postgres → public.hook_invite_only.

create or replace function public.hook_invite_only(event jsonb)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(event->'user'->>'email', '')));
begin
  if v_email <> '' and (
       exists (select 1 from public.property_invites i where lower(i.email) = v_email)
    or exists (select 1 from public.waitlist w where lower(w.email) = v_email and w.invited_at is not null)
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Not invited: CoveyTracker is invite-only during the beta.'));
end;
$$;

revoke all on function public.hook_invite_only(jsonb) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.hook_invite_only(jsonb) from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.hook_invite_only(jsonb) to supabase_auth_admin;
  end if;
end $$;
