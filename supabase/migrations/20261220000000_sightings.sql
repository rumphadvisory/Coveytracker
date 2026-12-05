-- Other game sightings (woodcock, turkey, dove, ducks, coyote…): gps_marks type 'sighting' with species,
-- category = how (flushed/seen/heard) and birds = how many. Quail stats only count 'covey' and 'contact'.
alter table public.gps_marks drop constraint if exists gps_marks_type_check;
alter table public.gps_marks add constraint gps_marks_type_check check (type in ('covey', 'contact', 'scout', 'sighting'));
-- Counts can be bigger than a covey (a flock of doves or geese).
alter table public.gps_marks drop constraint if exists gps_marks_birds_check;
alter table public.gps_marks add constraint gps_marks_birds_check check (birds is null or birds between 1 and 999);
notify pgrst, 'reload schema';
