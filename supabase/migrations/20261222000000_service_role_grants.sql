-- The coaching-run edge function reads every table with the service role (on Supabase's servers only).
-- Some projects lack the default table grants for service_role ("permission denied for table
-- property_members"); restore Supabase's standard grants. Safe to re-run.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
