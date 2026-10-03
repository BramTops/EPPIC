create table public.events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  internal_name text not null,
  public_title text,
  status text not null default 'draft',
  moderation_mode text not null,
  join_token text not null,
  show_token text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_internal_name_length
    check (char_length(internal_name) between 1 and 40),
  constraint events_internal_name_trimmed
    check (internal_name = btrim(internal_name)),
  constraint events_public_title_length
    check (public_title is null or char_length(public_title) between 1 and 40),
  constraint events_public_title_trimmed
    check (public_title is null or public_title = btrim(public_title)),
  constraint events_status_valid
    check (status in ('draft', 'live', 'ended')),
  constraint events_moderation_mode_valid
    check (moderation_mode in ('automatic', 'manual')),
  constraint events_join_token_length
    check (char_length(join_token) = 43),
  constraint events_show_token_length
    check (char_length(show_token) = 43),
  constraint events_tokens_distinct
    check (join_token <> show_token),
  constraint events_join_token_unique unique (join_token),
  constraint events_show_token_unique unique (show_token)
);

create index events_owner_id_created_at_idx
  on public.events (owner_id, created_at desc);

revoke all on table public.events from anon, authenticated, service_role;
grant select, insert, update on table public.events to service_role;

alter table public.events enable row level security;

comment on table public.events is
  'Server-only event records. Authorization is enforced by the EPPIC API.';
comment on column public.events.join_token is
  'Sensitive guest-upload capability. Never expose except inside an owner share link.';
comment on column public.events.show_token is
  'Sensitive slideshow capability. Never expose except inside an owner share link.';
