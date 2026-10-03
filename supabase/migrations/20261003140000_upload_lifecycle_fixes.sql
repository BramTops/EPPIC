-- Count every received attempt and preserve moderation policy at submission.
-- Applied migrations remain immutable; this replaces only the affected RPCs.
alter table public.photos add column requires_approval boolean not null default false;

update public.photos p set requires_approval = true
from public.events e
where p.event_id = e.id and not p.host_upload
  and (p.status = 'pending' or (p.status = 'reserved' and e.moderation_mode = 'manual'));

create or replace function public.reserve_guest_photo(
  p_event_id uuid,
  p_guest_id uuid,
  p_submission_id uuid,
  p_cooldown_seconds integer,
  p_photo_limit integer
)
returns table (photo_id uuid, outcome text, retry_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  v_existing public.photos%rowtype;
  v_used integer;
  v_last timestamptz;
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_event_id::text || p_guest_id::text, 0));

  -- An abandoned transfer is terminal, but still counts toward the allowance.
  update public.photos set status = 'failed', updated_at = now()
  where event_id = p_event_id and guest_id = p_guest_id
    and status = 'reserved' and created_at <= now() - interval '5 minutes';

  select * into v_existing from public.photos
  where event_id = p_event_id and submission_id = p_submission_id;
  if found then
    if v_existing.guest_id is distinct from p_guest_id then
      return query select null::uuid, 'conflict', null::timestamptz;
    elsif v_existing.status in ('reserved', 'pending', 'accepted') then
      return query select v_existing.id, case when v_existing.status = 'reserved' then 'reserved' else 'exists' end, null::timestamptz;
    else
      return query select null::uuid, 'conflict', null::timestamptz;
    end if;
    return;
  end if;

  -- Pending manual approval is non-terminal, just like an active transfer.
  if exists (
    select 1 from public.photos
    where event_id = p_event_id and guest_id = p_guest_id
      and status in ('reserved', 'pending')
  ) then
    return query select null::uuid, 'in_flight', null::timestamptz;
    return;
  end if;

  select count(*), max(created_at) into v_used, v_last from public.photos
  where event_id = p_event_id and guest_id = p_guest_id;
  if v_used >= p_photo_limit then
    return query select null::uuid, 'limit', null::timestamptz;
    return;
  end if;
  if v_last is not null and v_last + make_interval(secs => p_cooldown_seconds) > now() then
    return query select null::uuid, 'cooldown', v_last + make_interval(secs => p_cooldown_seconds);
    return;
  end if;

  insert into public.photos (event_id, submission_id, guest_id, requires_approval)
  select p_event_id, p_submission_id, p_guest_id, e.moderation_mode = 'manual'
  from public.events e where e.id = p_event_id
  returning id into v_id;
  return query select v_id, 'reserved', null::timestamptz;
end;
$$;

create or replace function public.finalize_photo(
  p_photo_id uuid,
  p_width integer,
  p_height integer,
  p_byte_size integer,
  p_thumb_byte_size integer,
  p_phash bigint
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_photo public.photos%rowtype;
  v_event_id uuid;
  v_group uuid;
  v_status text;
begin
  select event_id into v_event_id from public.photos where id = p_photo_id;
  if not found then return null; end if;
  -- Two simultaneous near-duplicates must see one another's committed result.
  perform pg_advisory_xact_lock(hashtextextended('photo-group:' || v_event_id::text, 0));
  select p.* into v_photo from public.photos p where p.id = p_photo_id for update;
  if not found then return null; end if;
  if v_photo.status <> 'reserved' then return v_photo.status; end if;

  if p_phash is not null then
    select coalesce(c.group_id, c.id) into v_group
    from public.photos c
    where c.event_id = v_photo.event_id and c.id <> v_photo.id
      and c.status in ('pending', 'accepted') and c.phash is not null
      and bit_count((c.phash # p_phash)::bit(64)) <= 5
    order by c.created_at, c.id limit 1;
  end if;
  update public.photos set
    status = case when v_photo.host_upload or not v_photo.requires_approval then 'accepted' else 'pending' end,
    width = p_width, height = p_height, byte_size = p_byte_size,
    thumb_byte_size = p_thumb_byte_size, phash = p_phash, group_id = v_group,
    finalized_at = now(), updated_at = now()
  where id = p_photo_id returning status into v_status;
  return v_status;
end;
$$;

-- Group membership mutations use the same lock as finalization, so a new
-- duplicate cannot attach to a representative being deleted or promoted.
create or replace function public.moderate_photos(p_event_id uuid, p_ids uuid[], p_action text)
returns table (id uuid, status text, remove_objects boolean)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_next text;
  v_from text[];
  v_changed uuid[];
  v_removed uuid[];
  v_rep uuid;
  v_successor uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('photo-group:' || p_event_id::text, 0));
  case p_action
    when 'accept' then v_next := 'accepted'; v_from := array['pending'];
    when 'reject' then v_next := 'rejected'; v_from := array['pending'];
    when 'delete' then v_next := 'deleted'; v_from := array['pending', 'accepted', 'rejected'];
    else raise exception 'unknown moderation action %', p_action;
  end case;
  with previous as (
    select t.id, t.status from public.photos t
    where t.event_id = p_event_id and t.id = any(p_ids)
  ), changed as (
    update public.photos p set status = v_next,
      group_id = case when v_next = 'accepted' then p.group_id end,
      updated_at = now()
    from previous
    where p.id = previous.id and p.status = any(v_from)
    returning p.id, previous.status as previous_status
  )
  select array_agg(c.id),
    array_agg(c.id) filter (where v_next <> 'accepted' and c.previous_status <> 'rejected')
  into v_changed, v_removed from changed c;
  if v_next <> 'accepted' and v_changed is not null then
    foreach v_rep in array v_changed loop
      select m.id into v_successor from public.photos m
      where m.group_id = v_rep and m.status in ('pending', 'accepted')
      order by m.created_at, m.id limit 1;
      if found then
        update public.photos m set group_id = v_successor where m.group_id = v_rep and m.id <> v_successor;
        update public.photos m set group_id = null where m.id = v_successor;
      end if;
    end loop;
  end if;
  return query
  select p.id, p.status, p.id = any(coalesce(v_removed, '{}'::uuid[]))
  from public.photos p
  where p.event_id = p_event_id and p.id = any(p_ids) and p.status = v_next;
end;
$$;

create or replace function public.regroup_photo(p_event_id uuid, p_photo_id uuid, p_action text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_rep uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('photo-group:' || p_event_id::text, 0));
  select group_id into v_rep from public.photos
  where event_id = p_event_id and id = p_photo_id and status in ('pending', 'accepted')
  for update;
  if v_rep is null then return false; end if;
  if p_action = 'separate' then
    update public.photos set group_id = null where id = p_photo_id;
  elsif p_action = 'promote' then
    update public.photos set group_id = p_photo_id where group_id = v_rep and id <> p_photo_id;
    update public.photos set group_id = p_photo_id where id = v_rep;
    update public.photos set group_id = null where id = p_photo_id;
  else
    raise exception 'unknown regroup action %', p_action;
  end if;
  return true;
end;
$$;

revoke all on function public.reserve_guest_photo(uuid, uuid, uuid, integer, integer),
  public.finalize_photo(uuid, integer, integer, integer, integer, bigint),
  public.moderate_photos(uuid, uuid[], text), public.regroup_photo(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.reserve_guest_photo(uuid, uuid, uuid, integer, integer),
  public.finalize_photo(uuid, integer, integer, integer, integer, bigint),
  public.moderate_photos(uuid, uuid[], text), public.regroup_photo(uuid, uuid, text)
  to service_role;
