-- Full product model: scheduled events, co-hosts, host invitations, guest
-- limits, similarity groups, display accounting and retention.
--
-- The lean-beta tables held no production data, so they are replaced rather
-- than altered. Every table follows the server-only convention from the
-- foundation migration: RLS on, no anon/authenticated grants, and only the
-- service role (used by the EPPIC API) may read or write.

drop function public.finalize_photo_reservation(uuid, uuid, integer, integer, bigint);
drop table public.photos;
drop table public.events;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  suspended_at timestamptz,
  deleted_at timestamptz,
  constraint profiles_email_normalized check (email = lower(btrim(email)))
);

create table public.host_invitations (
  email text primary key,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  revoked_at timestamptz,
  constraint host_invitations_email_normalized
    check (email = lower(btrim(email)) and char_length(email) between 3 and 254)
);

create index host_invitations_invited_by_idx on public.host_invitations (invited_by);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  internal_name text not null,
  public_title text,
  public_subtitle text,
  timezone text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  uploads_start_at timestamptz not null,
  uploads_end_at timestamptz not null,
  enabled boolean not null default true,
  moderation_mode text not null default 'automatic',
  allow_camera boolean not null default true,
  allow_library boolean not null default true,
  slide_seconds smallint not null default 8,
  invite_mode text not null default 'both',
  title_style text not null default 'modern',
  subtitle_style text not null default 'modern',
  title_effect text not null default 'shadow',
  subtitle_effect text not null default 'shadow',
  guest_cooldown_seconds smallint not null default 60,
  guest_photo_limit smallint not null default 50,
  join_token text not null unique,
  show_token text not null unique,
  delete_after timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_internal_name_valid
    check (internal_name = btrim(internal_name) and char_length(internal_name) between 1 and 40),
  constraint events_public_title_valid
    check (public_title is null or (public_title = btrim(public_title) and char_length(public_title) between 1 and 40)),
  constraint events_public_subtitle_valid
    check (public_subtitle is null or (public_subtitle = btrim(public_subtitle) and char_length(public_subtitle) between 1 and 80)),
  constraint events_envelope_valid
    check (ends_at > starts_at and ends_at <= starts_at + interval '12 hours'),
  constraint events_upload_window_valid
    check (uploads_start_at >= starts_at and uploads_end_at <= ends_at and uploads_end_at > uploads_start_at),
  constraint events_capture_allowed check (allow_camera or allow_library),
  constraint events_moderation_mode_valid check (moderation_mode in ('automatic', 'manual')),
  constraint events_slide_seconds_valid check (slide_seconds between 3 and 30),
  constraint events_invite_mode_valid check (invite_mode in ('url', 'qr', 'both', 'hidden')),
  constraint events_styles_valid check (
    title_style in ('modern', 'classic', 'timeless', 'bold')
    and subtitle_style in ('modern', 'classic', 'timeless', 'bold')
    and title_effect in ('none', 'shadow', 'outline')
    and subtitle_effect in ('none', 'shadow', 'outline')
  ),
  constraint events_guest_limits_valid
    check (guest_cooldown_seconds between 30 and 3600 and guest_photo_limit between 1 and 100),
  constraint events_tokens_valid
    check (char_length(join_token) = 43 and char_length(show_token) = 43 and join_token <> show_token)
);

-- Internal names are unique per owner after trimming and case folding.
create unique index events_owner_internal_name_key on public.events (owner_id, lower(internal_name));
create index events_owner_starts_at_idx on public.events (owner_id, starts_at desc);

-- A co-host grant is keyed by email so it can exist before the account does.
create table public.event_cohosts (
  event_id uuid not null references public.events (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  primary key (event_id, email),
  constraint event_cohosts_email_normalized
    check (email = lower(btrim(email)) and char_length(email) between 3 and 254)
);

create index event_cohosts_email_idx on public.event_cohosts (email);

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  -- Client-generated idempotency key: transport retries reuse it.
  submission_id uuid not null,
  status text not null default 'reserved',
  host_upload boolean not null default false,
  -- Anonymous, event-scoped guest footprint. Never shown to hosts.
  guest_id uuid,
  uploader_id uuid references auth.users (id) on delete set null,
  uploader_email text,
  width integer,
  height integer,
  byte_size integer,
  thumb_byte_size integer,
  -- 64-bit difference hash used to group visually near-identical photos.
  phash bigint,
  -- Points at the group representative; null for representatives and loners.
  group_id uuid references public.photos (id) on delete set null,
  display_count integer not null default 0,
  last_shown_at timestamptz,
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint photos_submission_unique unique (event_id, submission_id),
  constraint photos_status_valid
    check (status in ('reserved', 'pending', 'accepted', 'rejected', 'failed', 'deleted')),
  constraint photos_uploader_valid check (host_upload = (guest_id is null)),
  constraint photos_finalized_valid check (
    status in ('reserved', 'failed')
    or (width between 1 and 3840 and height between 1 and 3840 and byte_size > 0 and finalized_at is not null)
  ),
  constraint photos_group_not_self check (group_id <> id)
);

create index photos_event_created_idx on public.photos (event_id, created_at desc);
create index photos_event_guest_idx on public.photos (event_id, guest_id, created_at desc)
  where guest_id is not null;
create index photos_group_idx on public.photos (group_id) where group_id is not null;
create index photos_uploader_idx on public.photos (uploader_id) where uploader_id is not null;

revoke all on table public.profiles, public.host_invitations, public.events, public.event_cohosts, public.photos
  from anon, authenticated, service_role;
grant select, insert, update, delete
  on table public.profiles, public.host_invitations, public.events, public.event_cohosts, public.photos
  to service_role;

alter table public.profiles enable row level security;
alter table public.host_invitations enable row level security;
alter table public.events enable row level security;
alter table public.event_cohosts enable row level security;
alter table public.photos enable row level security;

-- Creates the profile on first authenticated request, records invitation
-- acceptance, and reports suspension. last_seen_at is throttled so polling
-- hosts do not write on every request.
create function public.touch_profile(p_user_id uuid, p_email text)
returns table (suspended boolean, deleted boolean)
language plpgsql
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, email) values (p_user_id, p_email)
  on conflict (user_id) do update set last_seen_at = now()
    where public.profiles.last_seen_at < now() - interval '5 minutes';

  update public.host_invitations set accepted_at = now()
  where email = p_email and accepted_at is null;

  return query
  select p.suspended_at is not null, p.deleted_at is not null
  from public.profiles p where p.user_id = p_user_id;
end;
$$;

-- 'blocked' for suspended/deleted accounts, 'eligible' when the email may
-- sign in or register, null otherwise. Admin allowlisting happens in the API.
create function public.sign_in_eligibility(p_email text)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.profiles
      where email = p_email and (suspended_at is not null or deleted_at is not null)
    ) then 'blocked'
    when exists (select 1 from public.profiles where email = p_email)
      or exists (select 1 from public.host_invitations where email = p_email and revoked_at is null)
      or exists (select 1 from public.event_cohosts where email = p_email)
    then 'eligible'
  end;
$$;

-- Serializes reservations per guest so cooldown, photo limit and the single
-- in-flight upload rule cannot be bypassed by parallel requests.
create function public.reserve_guest_photo(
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

  select * into v_existing from public.photos
  where event_id = p_event_id and submission_id = p_submission_id;
  if found then
    if v_existing.guest_id is distinct from p_guest_id then
      return query select null::uuid, 'conflict', null::timestamptz;
    else
      return query select v_existing.id, case when v_existing.status = 'reserved' then 'reserved' else 'exists' end, null::timestamptz;
    end if;
    return;
  end if;

  -- A reservation older than five minutes is treated as abandoned: the
  -- browser finishes processing before reserving, so only transfer remains.
  if exists (
    select 1 from public.photos
    where event_id = p_event_id and guest_id = p_guest_id
      and status = 'reserved' and created_at > now() - interval '5 minutes'
  ) then
    return query select null::uuid, 'in_flight', null::timestamptz;
    return;
  end if;

  -- Every upload the service received counts, whatever its later outcome.
  select count(*), max(created_at) into v_used, v_last from public.photos
  where event_id = p_event_id and guest_id = p_guest_id
    and (status <> 'reserved' or created_at > now() - interval '5 minutes');

  if v_used >= p_photo_limit then
    return query select null::uuid, 'limit', null::timestamptz;
    return;
  end if;

  if v_last is not null and v_last + make_interval(secs => p_cooldown_seconds) > now() then
    return query select null::uuid, 'cooldown', v_last + make_interval(secs => p_cooldown_seconds);
    return;
  end if;

  insert into public.photos (event_id, submission_id, guest_id)
  values (p_event_id, p_submission_id, p_guest_id)
  returning id into v_id;

  return query select v_id, 'reserved', null::timestamptz;
end;
$$;

-- Moves a verified reservation to accepted (automatic mode or host upload) or
-- pending, and joins it to an existing similarity group. The Hamming
-- threshold is deliberately conservative: a missed duplicate only repeats a
-- slide, while a false match would hide a distinct photo.
create function public.finalize_photo(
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
  v_mode text;
  v_group uuid;
  v_status text;
begin
  select p.* into v_photo from public.photos p where p.id = p_photo_id for update;
  if not found then return null; end if;
  if v_photo.status <> 'reserved' then return v_photo.status; end if;

  select moderation_mode into v_mode from public.events where id = v_photo.event_id;

  if p_phash is not null then
    select coalesce(c.group_id, c.id) into v_group
    from public.photos c
    where c.event_id = v_photo.event_id
      and c.id <> v_photo.id
      and c.status in ('pending', 'accepted')
      and c.phash is not null
      and bit_count((c.phash # p_phash)::bit(64)) <= 5
    order by c.created_at
    limit 1;
  end if;

  update public.photos set
    status = case when v_photo.host_upload or v_mode = 'automatic' then 'accepted' else 'pending' end,
    width = p_width,
    height = p_height,
    byte_size = p_byte_size,
    thumb_byte_size = p_thumb_byte_size,
    phash = p_phash,
    group_id = v_group,
    finalized_at = now(),
    updated_at = now()
  where id = p_photo_id
  returning status into v_status;

  return v_status;
end;
$$;

-- Applies one moderation action to many photos. Returns every requested
-- photo that now has the target status; remove_objects marks rows whose
-- Storage objects the API must delete. When a group representative leaves
-- the library, its oldest remaining member takes over.
create function public.moderate_photos(p_event_id uuid, p_ids uuid[], p_action text)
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
    update public.photos p set
      status = v_next,
      group_id = case when v_next = 'accepted' then p.group_id end,
      updated_at = now()
    from previous
    where p.id = previous.id and p.status = any(v_from)
    returning p.id, previous.status as previous_status
  )
  select
    array_agg(c.id),
    -- Rejected photos already lost their objects when they were rejected.
    array_agg(c.id) filter (where v_next <> 'accepted' and c.previous_status <> 'rejected')
  into v_changed, v_removed
  from changed c;

  if v_next <> 'accepted' and v_changed is not null then
    foreach v_rep in array v_changed loop
      select m.id into v_successor from public.photos m
      where m.group_id = v_rep and m.status in ('pending', 'accepted')
      order by m.created_at limit 1;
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

-- Host correction of a similarity group: promote a member to representative,
-- or separate it so it rotates on its own.
create function public.regroup_photo(p_event_id uuid, p_photo_id uuid, p_action text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_rep uuid;
begin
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

-- Event-global display accounting shared by every open show page.
create function public.record_photo_displays(p_event_id uuid, p_ids uuid[])
returns void
language sql
set search_path = ''
as $$
  update public.photos p set display_count = p.display_count + shown.n, last_shown_at = now()
  from (select u.id, count(*)::integer as n from unnest(p_ids) as u(id) group by u.id) shown
  where p.id = shown.id and p.event_id = p_event_id and p.status = 'accepted';
$$;

create function public.storage_usage_bytes()
returns bigint
language sql
stable
set search_path = ''
as $$
  select coalesce(sum((metadata ->> 'size')::bigint), 0)::bigint
  from storage.objects where bucket_id = 'event-photos';
$$;

-- Assigns the immutable deletion deadline once an event has ended. Under
-- storage pressure (80% of the quota) newly ended events keep 24 hours
-- instead of seven days; existing deadlines never move.
create function public.assign_event_retention(p_quota_bytes bigint)
returns void
language sql
set search_path = ''
as $$
  update public.events set delete_after = ends_at + case
    when (select public.storage_usage_bytes()) > p_quota_bytes * 0.8 then interval '24 hours'
    else interval '7 days'
  end
  where delete_after is null and ends_at <= now();
$$;

create function public.admin_stats(p_since timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'hosts', (select jsonb_build_object(
      'total', count(*) filter (where deleted_at is null),
      'active', count(*) filter (where deleted_at is null and suspended_at is null and last_seen_at >= p_since),
      'suspended', count(*) filter (where deleted_at is null and suspended_at is not null)
    ) from public.profiles),
    'invitations', (select jsonb_build_object(
      'issued', count(*) filter (where created_at >= p_since),
      'accepted', count(*) filter (where accepted_at >= p_since),
      'revoked', count(*) filter (where revoked_at >= p_since)
    ) from public.host_invitations),
    'events', (select jsonb_build_object(
      'upcoming', count(*) filter (where starts_at > now()),
      'active', count(*) filter (where starts_at <= now() and ends_at > now()),
      'ended', count(*) filter (where ends_at <= now())
    ) from public.events),
    'photos', (select jsonb_build_object(
      'uploaded', count(*) filter (where status <> 'reserved'),
      'processing', count(*) filter (where status = 'reserved' and created_at > now() - interval '5 minutes'),
      'pending', count(*) filter (where status = 'pending'),
      'accepted', count(*) filter (where status = 'accepted'),
      'rejected', count(*) filter (where status = 'rejected'),
      'failed', count(*) filter (where status = 'failed'),
      'deleted', count(*) filter (where status = 'deleted'),
      'avgReadySeconds', round(extract(epoch from avg(finalized_at - created_at)))
    ) from public.photos where created_at >= p_since),
    'storageBytes', public.storage_usage_bytes()
  );
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'touch_profile(uuid, text)',
    'sign_in_eligibility(text)',
    'reserve_guest_photo(uuid, uuid, uuid, integer, integer)',
    'finalize_photo(uuid, integer, integer, integer, integer, bigint)',
    'moderate_photos(uuid, uuid[], text)',
    'regroup_photo(uuid, uuid, text)',
    'record_photo_displays(uuid, uuid[])',
    'storage_usage_bytes()',
    'assign_event_retention(bigint)',
    'admin_stats(timestamptz)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end;
$$;

-- Browser-normalized photos fit 3840x2160 at WebP quality 82; detailed
-- scenes can exceed the former 5 MiB cap.
update storage.buckets set file_size_limit = 10485760 where id = 'event-photos';
