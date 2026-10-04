-- Per-day photo activity for the admin chart. Same source and period filter
-- as admin_stats, so the daily series sums to the reported photo totals.
create function public.admin_daily(p_since timestamptz)
returns table (day date, uploaded integer, accepted integer, rejected integer)
language sql
stable
set search_path = ''
as $$
  select (p.created_at at time zone 'UTC')::date,
    count(*)::integer,
    (count(*) filter (where p.status = 'accepted'))::integer,
    (count(*) filter (where p.status = 'rejected'))::integer
  from public.photos p
  where p.created_at >= p_since and p.status <> 'reserved'
  group by 1
  order by 1;
$$;

revoke all on function public.admin_daily(timestamptz) from public, anon, authenticated;
grant execute on function public.admin_daily(timestamptz) to service_role;
