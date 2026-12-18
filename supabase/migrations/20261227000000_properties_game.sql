-- What a place hunts (Manage → Place, onboarding): quail, dove, ducks, deer. Null until asked.
-- Steers the Home nudges (e.g. dove setup) and tells us which modules clubs are waiting on.
alter table public.properties add column if not exists game text[];

notify pgrst, 'reload schema';
