-- Where a beta signup came from: "home" (home page form), "beta" (/beta page) or "beta:<from>" (/beta?from=instagram).
-- Shown in Command center → Waitlist and Overview. Anon can still only insert (no select policy).
alter table public.waitlist add column if not exists source text check (char_length(source) <= 60);
