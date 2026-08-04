-- Application tables are accessed through the Data API only by the server
-- secret/service role. Remove legacy automatic grants so future migrations
-- must state every privilege explicitly.
alter default privileges for role postgres in schema public
  revoke select, insert, update, delete on tables
  from anon, authenticated, service_role;

alter default privileges for role postgres in schema public
  revoke usage, select on sequences
  from anon, authenticated, service_role;

-- M2+ table migrations must, in the same migration:
--   1. revoke all table privileges from anon and authenticated;
--   2. grant only required table/sequence privileges to service_role;
--   3. enable row level security; and
--   4. create no anon or authenticated policies.
