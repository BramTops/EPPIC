import { randomBytes } from 'node:crypto'

import {
  INVITE_MODES,
  LIMITS,
  MODERATION_MODES,
  TEXT_EFFECTS,
  TEXT_STYLES,
  eventPhase,
  preloadCutoff,
  scheduleIssue,
} from '../shared/rules.js'
import type { EventDetail, EventSettings, EventSummary, Role } from '../shared/types.js'
import type { Host } from './auth.js'
import { allRows, db, must } from './db.js'
import { env } from './env.js'
import { HttpError, invalid, notFound } from './http.js'
import { photoPath, remove, signReads, thumbPath } from './storage.js'
import * as read from './validate.js'

// One mapping between API fields and columns keeps reads and writes in sync.
const COLUMNS = {
  internalName: 'internal_name',
  publicTitle: 'public_title',
  publicSubtitle: 'public_subtitle',
  timezone: 'timezone',
  startsAt: 'starts_at',
  endsAt: 'ends_at',
  uploadsStartAt: 'uploads_start_at',
  uploadsEndAt: 'uploads_end_at',
  enabled: 'enabled',
  moderationMode: 'moderation_mode',
  allowCamera: 'allow_camera',
  allowLibrary: 'allow_library',
  slideSeconds: 'slide_seconds',
  inviteMode: 'invite_mode',
  titleStyle: 'title_style',
  subtitleStyle: 'subtitle_style',
  titleEffect: 'title_effect',
  subtitleEffect: 'subtitle_effect',
  guestCooldownSeconds: 'guest_cooldown_seconds',
  guestPhotoLimit: 'guest_photo_limit',
} as const satisfies Record<keyof EventSettings, string>

const SCHEDULE_FIELDS = ['timezone', 'startsAt', 'endsAt', 'uploadsStartAt', 'uploadsEndAt'] as const

export type EventRow = {
  id: string
  owner_id: string
  join_token: string
  show_token: string
  delete_after: string | null
  [column: string]: unknown
}

export const EVENT_SELECT = `id, owner_id, join_token, show_token, delete_after, ${Object.values(COLUMNS).join(', ')}`

export function toSettings(row: EventRow): EventSettings {
  const settings = Object.fromEntries(Object.entries(COLUMNS).map(([field, column]) => [field, row[column]]))
  // timestamptz values come back with a +00:00 offset; normalize to ISO Z.
  for (const field of SCHEDULE_FIELDS.slice(1)) settings[field] = new Date(settings[field] as string).toISOString()
  return settings as EventSettings
}

function toColumns(settings: Partial<EventSettings>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(settings).map(([field, value]) => [COLUMNS[field as keyof EventSettings], value]),
  )
}

/** Parses the settings present in a request body; absent fields stay absent. */
export function readSettings(body: Record<string, unknown>): Partial<EventSettings> {
  const readers: { [K in keyof EventSettings]: (value: unknown) => EventSettings[K] } = {
    internalName: (value) => read.text(value, 'Internal name', LIMITS.nameLength),
    publicTitle: (value) => read.optionalText(value, 'Public title', LIMITS.nameLength),
    publicSubtitle: (value) => read.optionalText(value, 'Public subtitle', LIMITS.subtitleLength),
    timezone: read.timezone,
    startsAt: (value) => read.instant(value, 'Start'),
    endsAt: (value) => read.instant(value, 'End'),
    uploadsStartAt: (value) => read.instant(value, 'Upload start'),
    uploadsEndAt: (value) => read.instant(value, 'Upload end'),
    enabled: (value) => read.bool(value, 'Enabled'),
    moderationMode: (value) => read.oneOf(value, 'Moderation', MODERATION_MODES),
    allowCamera: (value) => read.bool(value, 'Camera uploads'),
    allowLibrary: (value) => read.bool(value, 'Library uploads'),
    slideSeconds: (value) => read.integer(value, 'Slide duration', LIMITS.slideSeconds.min, LIMITS.slideSeconds.max),
    inviteMode: (value) => read.oneOf(value, 'Invitation', INVITE_MODES),
    titleStyle: (value) => read.oneOf(value, 'Title style', TEXT_STYLES),
    subtitleStyle: (value) => read.oneOf(value, 'Subtitle style', TEXT_STYLES),
    titleEffect: (value) => read.oneOf(value, 'Title effect', TEXT_EFFECTS),
    subtitleEffect: (value) => read.oneOf(value, 'Subtitle effect', TEXT_EFFECTS),
    guestCooldownSeconds: (value) =>
      read.integer(value, 'Cooldown', LIMITS.guestCooldownSeconds.min, LIMITS.guestCooldownSeconds.max),
    guestPhotoLimit: (value) =>
      read.integer(value, 'Photo limit', LIMITS.guestPhotoLimit.min, LIMITS.guestPhotoLimit.max),
  }
  const settings: Record<string, unknown> = {}
  for (const [field, reader] of Object.entries(readers)) {
    if (field in body) settings[field] = (reader as (value: unknown) => unknown)(body[field])
  }
  return settings as Partial<EventSettings>
}

const createToken = () => randomBytes(32).toString('base64url')

function expired(row: Pick<EventRow, 'delete_after'> & { ends_at?: unknown }, now = Date.now()): boolean {
  const deadline = row.delete_after ? Date.parse(row.delete_after) :
    typeof row.ends_at === 'string' ? Date.parse(row.ends_at) + LIMITS.retentionDays * 86_400_000 : Number.POSITIVE_INFINITY
  return deadline <= now
}

/** Ended events receive their immutable deadline even when cron has not run. */
async function ensureRetention(row: EventRow): Promise<void> {
  if (row.delete_after !== null || Date.parse(row.ends_at as string) > Date.now()) return
  await assignRetention()
  const latest = must(await db().from('events').select('delete_after').eq('id', row.id).maybeSingle()) as { delete_after: string | null } | null
  if (!latest) throw notFound('Event not found.')
  row.delete_after = latest.delete_after
}

function scheduleError(settings: EventSettings, creating: boolean): HttpError | null {
  const issue = scheduleIssue(settings, creating)
  return issue ? new HttpError(422, 'schedule_invalid', 'The schedule is not valid.', { issue }) : null
}

function nameTaken(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505' &&
    'message' in error && String(error.message).includes('internal_name')
}

/** Public-route lookup: disabled or retention-expired events behave as nonexistent. */
export async function eventByToken(column: 'join_token' | 'show_token', token: string): Promise<EventRow> {
  const row = must(
    await db().from('events').select(EVENT_SELECT).eq(column, token).eq('enabled', true).maybeSingle(),
  ) as EventRow | null
  if (!row || expired(row)) throw notFound('This event link is not valid.')
  await ensureRetention(row)
  if (expired(row)) throw notFound('This event link is not valid.')
  return row
}

export type EventAccess = Readonly<{ row: EventRow; role: Role }>

/** The single host authorization point: owner, or co-host by verified email. */
export async function eventForHost(host: Host, eventId: string): Promise<EventAccess> {
  const row = must(
    await db()
      .from('events')
      .select(`${EVENT_SELECT}, event_cohosts(email)`)
      .eq('id', eventId)
      .eq('event_cohosts.email', host.email)
      .maybeSingle(),
  ) as (EventRow & { event_cohosts: unknown[] }) | null
  const role: Role | null = !row ? null : row.owner_id === host.id ? 'owner' : row.event_cohosts.length > 0 ? 'cohost' : null
  if (!row || !role || expired(row)) throw notFound('Event not found.')
  await ensureRetention(row)
  if (expired(row)) throw notFound('Event not found.')
  return { row, role }
}

/** Signed thumbnails per event id; a Storage outage leaves the list usable without covers. */
async function coverUrls(covers: readonly { eventId: string; photoId: string }[]): Promise<Map<string, string>> {
  if (covers.length === 0) return new Map()
  const urls = await signReads(covers.map((cover) => thumbPath(cover.eventId, cover.photoId))).catch(() => [])
  return new Map(covers.flatMap((cover, index) => (urls[index] ? [[cover.eventId, urls[index]] as const] : [])))
}

export async function listEvents(host: Host): Promise<EventSummary[]> {
  await assignRetention()
  // Two aliased embeds of photos: the pending count and the newest accepted photo as cover.
  const select = 'id, owner_id, internal_name, public_title, public_subtitle, timezone, starts_at, ends_at, enabled, ' +
    'delete_after, pending:photos(count), cover:photos(id)'
  const [owned, cohosted] = await Promise.all([
    db().from('events').select(select).eq('owner_id', host.id)
      .eq('pending.status', 'pending').eq('cover.status', 'accepted')
      .order('created_at', { referencedTable: 'cover', ascending: false }).limit(1, { referencedTable: 'cover' }),
    db().from('event_cohosts').select(`events(${select})`).eq('email', host.email)
      .eq('events.pending.status', 'pending').eq('events.cover.status', 'accepted')
      .order('created_at', { referencedTable: 'events.cover', ascending: false })
      .limit(1, { referencedTable: 'events.cover' }),
  ])
  type Row = EventRow & { pending: { count: number }[]; cover: { id: string }[] }
  const rows = [
    ...(must(owned) as unknown as Row[]),
    ...(must(cohosted) as unknown as { events: Row | null }[]).flatMap((grant) => (grant.events ? [grant.events] : [])),
  ].filter((row) => !expired(row))
  const covers = await coverUrls(
    rows.flatMap((row) => (row.cover[0] ? [{ eventId: row.id, photoId: row.cover[0].id }] : [])),
  )
  return rows
    .map((row) => ({
      id: row.id,
      role: row.owner_id === host.id ? ('owner' as const) : ('cohost' as const),
      internalName: row.internal_name as string,
      publicTitle: row.public_title as string | null,
      publicSubtitle: row.public_subtitle as string | null,
      timezone: row.timezone as string,
      startsAt: new Date(row.starts_at as string).toISOString(),
      endsAt: new Date(row.ends_at as string).toISOString(),
      enabled: row.enabled as boolean,
      pendingCount: row.pending[0]?.count ?? 0,
      deleteAfter: row.delete_after ? new Date(row.delete_after).toISOString() : null,
      coverUrl: covers.get(row.id) ?? null,
    }))
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
}

export async function eventDetail(access: EventAccess): Promise<EventDetail> {
  const { row, role } = access
  const [counts, cohosts] = await Promise.all([
    allRows((after, limit) => {
      const query = db().from('photos').select('id, status').eq('event_id', row.id)
        .in('status', ['pending', 'accepted']).order('id').limit(limit)
      return after ? query.gt('id', after) : query
    }),
    role === 'owner' ? db().from('event_cohosts').select('email').eq('event_id', row.id).order('created_at') : null,
  ])
  const statuses = (counts as { status: string }[]).map((photo) => photo.status)
  const pending = statuses.filter((status) => status === 'pending').length
  return {
    ...toSettings(row),
    id: row.id,
    role,
    joinUrl: `${env().appOrigin}/join#${row.join_token}`,
    showUrl: `${env().appOrigin}/show#${row.show_token}`,
    deleteAfter: row.delete_after ? new Date(row.delete_after).toISOString() : null,
    cohosts: cohosts ? (must(cohosts) as { email: string }[]).map((grant) => grant.email) : null,
    counts: { pending, accepted: statuses.length - pending, total: statuses.length },
  }
}

const DEFAULTS = {
  publicTitle: null,
  publicSubtitle: null,
  enabled: true,
  moderationMode: 'automatic',
  allowCamera: true,
  allowLibrary: true,
  slideSeconds: LIMITS.slideSeconds.default,
  // The join URL carries a 43-character token, so a readable URL alone is
  // impractical to type; showing the QR code next to it is the useful default.
  inviteMode: 'both',
  titleStyle: 'modern',
  subtitleStyle: 'modern',
  titleEffect: 'shadow',
  subtitleEffect: 'shadow',
  guestCooldownSeconds: LIMITS.guestCooldownSeconds.default,
  guestPhotoLimit: LIMITS.guestPhotoLimit.default,
} as const satisfies Partial<EventSettings>

export async function createEvent(host: Host, input: Partial<EventSettings>): Promise<string> {
  if (!input.internalName || !input.timezone || !input.startsAt || !input.endsAt) {
    throw invalid('Name, timezone, start and end are required.')
  }
  const settings: EventSettings = {
    ...DEFAULTS,
    ...(input as EventSettings),
    uploadsStartAt: input.uploadsStartAt ?? input.startsAt,
    uploadsEndAt: input.uploadsEndAt ?? input.endsAt,
  }
  const issue = scheduleError(settings, true)
  if (issue) throw issue

  const result = await db()
    .from('events')
    .insert({ ...toColumns(settings), owner_id: host.id, join_token: createToken(), show_token: createToken() })
    .select('id')
    .single()
  if (nameTaken(result.error)) throw new HttpError(409, 'name_taken', 'You already have an event with this name.')
  if (result.error?.code === '42501' && result.error.message.includes('event_owner_inactive')) {
    throw new HttpError(403, 'suspended', 'This account is suspended.')
  }
  return (must(result) as { id: string }).id
}

/**
 * Applies a partial update. Timing becomes read-only once the event has
 * ended. Moving the start can push preloaded host photos outside the
 * seven-day preload window; those are deleted, but only after the host
 * confirmed the exact count the server reports.
 */
export async function updateEvent(
  access: EventAccess,
  changes: Partial<EventSettings>,
  confirmDeletions: number | undefined,
): Promise<void> {
  const current = toSettings(access.row)
  const next: EventSettings = { ...current, ...changes }
  const timingChanged = SCHEDULE_FIELDS.some((field) => field in changes && changes[field] !== current[field])

  if (timingChanged) {
    if (eventPhase(current) === 'ended') throw new HttpError(409, 'schedule_locked', 'An ended event cannot be rescheduled.')
    const issue = scheduleError(next, false)
    if (issue) throw issue
  }

  let doomed: string[] = []
  if (Date.parse(next.startsAt) > Date.parse(current.startsAt)) {
    doomed = (await allRows((after, limit) => {
        const query = db()
          .from('photos')
          .select('id')
          .eq('event_id', access.row.id)
          .in('status', ['pending', 'accepted'])
          .lt('created_at', preloadCutoff(next.startsAt))
          .order('id').limit(limit)
        return after ? query.gt('id', after) : query
    })).map((photo) => photo.id)
    if (doomed.length > 0 && confirmDeletions !== doomed.length) {
      throw new HttpError(409, 'confirmation_required', 'Rescheduling deletes preloaded photos.', {
        count: doomed.length,
      })
    }
  }

  const result = await db()
    .from('events')
    .update({ ...toColumns(changes), updated_at: new Date().toISOString() })
    .eq('id', access.row.id)
  if (nameTaken(result.error)) throw new HttpError(409, 'name_taken', 'You already have an event with this name.')
  must(result)

  if (doomed.length > 0) await deletePhotos(access.row.id, doomed)
}

/** Ends a live event now; the rest of its timing stays as it was. */
export async function endEvent(access: EventAccess): Promise<void> {
  if (eventPhase(toSettings(access.row)) !== 'live') throw new HttpError(409, 'conflict', 'Only a live event can end.')
  const ended = must(await db().rpc('end_event', { p_event_id: access.row.id, p_quota_bytes: env().storageQuotaBytes })) as boolean
  if (!ended) throw new HttpError(409, 'conflict', 'Only a live event can end.')
}

export async function rotateToken(access: EventAccess, link: 'join' | 'show'): Promise<void> {
  must(
    await db()
      .from('events')
      .update({ [`${link}_token`]: createToken(), updated_at: new Date().toISOString() })
      .eq('id', access.row.id),
  )
}

export async function setCohost(access: EventAccess, host: Host, email: string, add: boolean): Promise<void> {
  if (access.role !== 'owner') throw new HttpError(403, 'forbidden', 'Only the owner manages co-hosts.')
  if (add && email === host.email) throw invalid('You already own this event.')
  const grants = db().from('event_cohosts')
  must(
    add
      ? await grants.upsert({ event_id: access.row.id, email }, { ignoreDuplicates: true })
      : await grants.delete().eq('event_id', access.row.id).eq('email', email),
  )
}

/** Marks photos deleted, then removes their objects; a failed removal is logged by the caller. */
export async function deletePhotos(eventId: string, ids: readonly string[]): Promise<void> {
  const rows = must(
    await db().rpc('moderate_photos', { p_event_id: eventId, p_ids: ids, p_action: 'delete' }),
  ) as { id: string; remove_objects: boolean }[]
  await remove(
    rows.filter((row) => row.remove_objects).flatMap((row) => [photoPath(eventId, row.id), thumbPath(eventId, row.id)]),
  )
}

export async function assignRetention(): Promise<void> {
  must(await db().rpc('assign_event_retention', { p_quota_bytes: env().storageQuotaBytes }))
}
