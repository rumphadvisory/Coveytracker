-- Birds in the bag by age and sex. Hunt cards record age (adult / juvenile) and sex (cock / hen) for
-- every bird. total_birds_cocks / total_birds_hens stay the adults (total_birds_adult is generated from
-- them); these record how many of total_birds_juvenile were cocks and hens. The rest weren't sexed.
alter table public.hunts add column if not exists juvenile_cocks int not null default 0 check (juvenile_cocks >= 0);
alter table public.hunts add column if not exists juvenile_hens int not null default 0 check (juvenile_hens >= 0);

notify pgrst, 'reload schema';
