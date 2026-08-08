create table public.photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete restrict,
  object_path text not null,
  status text not null default 'reserved',
  width integer,
  height integer,
  byte_size bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint photos_object_path_unique unique (object_path),
  constraint photos_object_path_exact
    check (object_path = 'events/' || event_id::text || '/' || id::text || '.webp'),
  constraint photos_status_valid
    check (status in ('reserved', 'pending', 'accepted', 'rejected', 'deleted')),
  constraint photos_state_metadata_valid
    check (
      (
        status = 'reserved'
        and width is null
        and height is null
        and byte_size is null
        and deleted_at is null
      )
      or (
        status in ('pending', 'accepted', 'rejected')
        and width is not null
        and height is not null
        and byte_size is not null
        and width between 1 and 2560
        and height between 1 and 2560
        and byte_size between 1 and 5242880
        and deleted_at is null
      )
      or (
        status = 'deleted'
        and width is not null
        and height is not null
        and byte_size is not null
        and width between 1 and 2560
        and height between 1 and 2560
        and byte_size between 1 and 5242880
        and deleted_at is not null
      )
    )
);

create index photos_event_id_created_at_idx
  on public.photos (event_id, created_at desc);

revoke all on table public.photos from anon, authenticated, service_role;
grant select, insert, update on table public.photos to service_role;

alter table public.photos enable row level security;

create function public.finalize_photo_reservation(
  p_event_id uuid,
  p_photo_id uuid,
  p_width integer,
  p_height integer,
  p_byte_size bigint
)
returns table (
  photo_id uuid,
  photo_status text,
  photo_width integer,
  photo_height integer,
  photo_byte_size bigint
)
language plpgsql
as $$
declare
  current_moderation_mode text;
begin
  select events.moderation_mode
  into current_moderation_mode
  from public.events
  where events.id = p_event_id
    and events.status = 'live'
  for update;

  if not found then
    return;
  end if;

  return query
  update public.photos
  set
    status = case current_moderation_mode
      when 'automatic' then 'accepted'
      else 'pending'
    end,
    width = p_width,
    height = p_height,
    byte_size = p_byte_size,
    updated_at = now()
  where photos.id = p_photo_id
    and photos.event_id = p_event_id
    and photos.status = 'reserved'
  returning
    photos.id,
    photos.status,
    photos.width,
    photos.height,
    photos.byte_size;
end;
$$;

revoke all on function public.finalize_photo_reservation(uuid, uuid, integer, integer, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.finalize_photo_reservation(uuid, uuid, integer, integer, bigint)
  to service_role;

comment on table public.photos is
  'Server-only photo reservations and finalized normalized WebP metadata.';
comment on column public.photos.object_path is
  'Immutable server-generated path in the private event-photos bucket.';
comment on function public.finalize_photo_reservation(uuid, uuid, integer, integer, bigint) is
  'Locks the live event and conditionally finalizes one reserved photo.';
