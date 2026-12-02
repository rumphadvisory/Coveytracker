-- Command center → Waitlist: platform admins can remove a waitlist row (for example an invite sent to a
-- wrong address). Cancelling an invite (invited_at back to null) already works through the admin update policy.
drop policy if exists "platform admins delete waitlist" on public.waitlist;
create policy "platform admins delete waitlist" on public.waitlist for delete using (public.is_platform_admin());
grant delete on public.waitlist to authenticated;
notify pgrst, 'reload schema';
