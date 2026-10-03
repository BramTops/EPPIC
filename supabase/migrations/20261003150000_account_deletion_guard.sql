-- Block account access before purging its data. The owner profile row is the
-- common lock for account deletion and in-flight event creation.
create function public.guard_event_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform p.user_id from public.profiles p
  where p.user_id = new.owner_id and p.suspended_at is null and p.deleted_at is null
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'event_owner_inactive';
  end if;
  return new;
end;
$$;

create trigger events_owner_active
before insert on public.events
for each row execute function public.guard_event_owner();

-- End-now assigns retention in the same transaction using the configured quota.
-- Scheduled ends receive their deadline on the next lookup or cron run.
create function public.end_event(p_event_id uuid, p_quota_bytes bigint)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
begin
  update public.events set
    ends_at = v_now,
    uploads_end_at = v_now,
    uploads_start_at = greatest(starts_at, least(uploads_start_at, v_now - interval '1 millisecond')),
    delete_after = coalesce(delete_after, v_now + case
      when public.storage_usage_bytes() > p_quota_bytes * 0.8 then interval '24 hours'
      else interval '7 days'
    end),
    updated_at = v_now
  where id = p_event_id and starts_at <= v_now and ends_at > v_now;
  return found;
end;
$$;

revoke all on function public.guard_event_owner(), public.end_event(uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.guard_event_owner(), public.end_event(uuid, bigint)
  to service_role;
