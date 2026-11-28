-- Each property's confirmed quail season: { season: "2026-2027", state: "GA", type: "wild" | "preserve",
-- start: "2026-11-14", end: "2027-02-28", confirmedAt }. Suggested from the state's regulations
-- (lib/regulations.ts) and confirmed by a manager. Managers can already update properties.
alter table public.properties add column if not exists hunting_season jsonb;
notify pgrst, 'reload schema';
