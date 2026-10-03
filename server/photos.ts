import { LIMITS, PHOTO_BOX, THUMB_BOX, eventPhase, hostUploadOpen, uploadPhase } from '../shared/rules.js'
import type {
  GuestUploadStatus,
  HostPhoto,
  JoinState,
  ModerationAction,
  Reservation,
  ShowPhoto,
  ShowSnapshot,
} from '../shared/types.js'
import type { Host } from './auth.js'
import { allRows, db, must } from './db.js'
import { env } from './env.js'
import { type EventRow, toSettings } from './events.js'
import { HttpError, notFound } from './http.js'
import { download, photoPath, READ_URL_TTL_SECONDS, remove, signReads, signUpload, thumbPath } from './storage.js'
import { validateWebp } from './webp.js'

const IN_FLIGHT_MS = 5 * 60_000
// Show pages reuse cached read URLs until they are this close to expiry.
const REFRESH_WITHIN_MS = 10 * 60_000

type PhotoRow = Readonly<{
  id: string
  event_id: string
  status: string
  host_upload: boolean
  width: number
  height: number
  group_id: string | null
  display_count: number
  last_shown_at: string | null
  created_at: string
}>

const iso = (value: string) => new Date(value).toISOString()

export async function listHostPhotos(eventId: string): Promise<HostPhoto[]> {
  const rows = (await allRows((after, limit) => {
    const query = db()
      .from('photos')
      .select('id, status, host_upload, width, height, group_id, display_count, created_at')
      .eq('event_id', eventId)
      .in('status', ['pending', 'accepted'])
      .order('id')
      .limit(limit)
    return after ? query.gt('id', after) : query
  })) as PhotoRow[]
  rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))

  const groupSizes = new Map<string, number>()
  for (const row of rows) if (row.group_id) groupSizes.set(row.group_id, (groupSizes.get(row.group_id) ?? 1) + 1)

  const urls = await signReads(rows.flatMap((row) => [thumbPath(eventId, row.id), photoPath(eventId, row.id)]))
  return rows.map((row, index) => ({
    id: row.id,
    status: row.status as HostPhoto['status'],
    createdAt: iso(row.created_at),
    width: row.width,
    height: row.height,
    hostUpload: row.host_upload,
    groupId: row.group_id,
    groupSize: row.group_id ? (groupSizes.get(row.group_id) ?? 2) : (groupSizes.get(row.id) ?? 1),
    displayCount: row.display_count,
    thumbUrl: urls[index * 2] ?? '',
    fullUrl: urls[index * 2 + 1] ?? '',
  }))
}

/**
 * Rejected photos lose their Storage objects immediately but keep a minimal
 * row: the guest's status view and upload allowance both depend on it.
 */
export async function moderate(eventId: string, ids: readonly string[], action: ModerationAction): Promise<number> {
  const rows = must(
    await db().rpc('moderate_photos', { p_event_id: eventId, p_ids: ids, p_action: action }),
  ) as { id: string; remove_objects: boolean }[]
  await remove(
    rows.filter((row) => row.remove_objects).flatMap((row) => [photoPath(eventId, row.id), thumbPath(eventId, row.id)]),
  )
  return rows.length
}

export async function regroup(eventId: string, photoId: string, action: 'promote' | 'separate'): Promise<void> {
  const changed = must(
    await db().rpc('regroup_photo', { p_event_id: eventId, p_photo_id: photoId, p_action: action }),
  ) as boolean
  if (!changed) throw new HttpError(409, 'conflict', 'This photo is not part of a group.')
}

async function uploadUrls(eventId: string, photoId: string): Promise<Reservation> {
  const [uploadUrl, thumbUploadUrl] = await Promise.all([
    signUpload(photoPath(eventId, photoId)),
    signUpload(thumbPath(eventId, photoId)),
  ])
  return { photoId, uploadUrl, thumbUploadUrl }
}

/** Host and co-host uploads bypass guest limits and moderation. */
export async function reserveHostPhoto(event: EventRow, host: Host, submissionId: string): Promise<Reservation> {
  if (!hostUploadOpen(toSettings(event))) {
    throw new HttpError(409, 'uploads_closed', 'Host uploads open seven days before the event and close when it ends.')
  }
  const inserted = await db()
    .from('photos')
    .insert({ event_id: event.id, submission_id: submissionId, host_upload: true, uploader_id: host.id, uploader_email: host.email })
    .select('id, status')
    .single()
  const row = (
    inserted.error?.code === '23505'
      ? must(
          await db().from('photos').select('id, status').eq('event_id', event.id).eq('submission_id', submissionId).single(),
        )
      : must(inserted)
  ) as { id: string; status: string }
  return row.status === 'reserved' ? uploadUrls(event.id, row.id) : { photoId: row.id }
}

export async function reserveGuestPhoto(event: EventRow, guestId: string, submissionId: string): Promise<Reservation> {
  if (uploadPhase(toSettings(event)) !== 'open') throw new HttpError(409, 'uploads_closed', 'Uploads are closed.')
  const result = must(
    await db()
      .rpc('reserve_guest_photo', {
        p_event_id: event.id,
        p_guest_id: guestId,
        p_submission_id: submissionId,
        p_cooldown_seconds: event.guest_cooldown_seconds,
        p_photo_limit: event.guest_photo_limit,
      })
      .single(),
  ) as { photo_id: string | null; outcome: string; retry_at: string | null }

  switch (result.outcome) {
    case 'reserved':
      return uploadUrls(event.id, result.photo_id!)
    case 'exists':
      return { photoId: result.photo_id! }
    case 'in_flight':
      throw new HttpError(409, 'upload_in_progress', 'Another upload from this device is still in progress.')
    case 'limit':
      throw new HttpError(429, 'limit_reached', 'The photo limit for this event is reached.')
    case 'cooldown':
      throw new HttpError(429, 'cooldown', 'Wait a moment before the next photo.', { retryAt: iso(result.retry_at!) })
    default:
      throw new HttpError(409, 'conflict', 'This upload cannot be reused.')
  }
}

async function failPhoto(eventId: string, photoId: string): Promise<void> {
  must(
    await db()
      .from('photos')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('id', photoId)
      .eq('event_id', eventId)
      .eq('status', 'reserved'),
  )
  await remove([photoPath(eventId, photoId), thumbPath(eventId, photoId)]).catch(() => undefined)
}

/**
 * Verifies both uploaded objects before the photo can become pending or
 * accepted. Dimensions come from the files themselves, not from the client.
 */
export async function finalizePhoto(
  eventId: string,
  photoId: string,
  _clientPhash: string | null,
  guestId: string | null,
): Promise<'pending' | 'accepted'> {
  let query = db().from('photos').select('status').eq('id', photoId).eq('event_id', eventId)
  query = guestId ? query.eq('guest_id', guestId) : query.eq('host_upload', true)
  const row = must(await query.maybeSingle()) as { status: string } | null
  if (!row) throw notFound('Upload not found.')
  if (row.status === 'pending' || row.status === 'accepted') return row.status
  if (row.status !== 'reserved') throw new HttpError(409, 'invalid_photo', 'This upload failed. Choose the photo again.')

  const [full, thumb] = await Promise.all([download(photoPath(eventId, photoId)), download(thumbPath(eventId, photoId))])
  if (!full || !thumb) throw new HttpError(409, 'upload_failed', 'The upload did not arrive. Try again.')
  const [fullInfo, thumbInfo] = await Promise.all([
    validateWebp(full, PHOTO_BOX, true),
    validateWebp(thumb, THUMB_BOX),
  ])
  if (
    !fullInfo ||
    !thumbInfo ||
    full.length > LIMITS.photoBytes ||
    thumb.length > LIMITS.thumbBytes ||
    fullInfo.width > PHOTO_BOX.width ||
    fullInfo.height > PHOTO_BOX.height ||
    thumbInfo.width > THUMB_BOX.width ||
    thumbInfo.height > THUMB_BOX.height
  ) {
    await failPhoto(eventId, photoId)
    throw new HttpError(422, 'invalid_photo', 'The processed photo is not valid.')
  }

  const status = must(
    await db().rpc('finalize_photo', {
      p_photo_id: photoId,
      p_width: fullInfo.width,
      p_height: fullInfo.height,
      p_byte_size: full.length,
      p_thumb_byte_size: thumb.length,
      p_phash: fullInfo.phash,
    }),
  ) as string
  if (status !== 'pending' && status !== 'accepted') throw new HttpError(409, 'conflict', 'This upload changed. Try again.')
  return status
}

/** A guest whose transfer failed releases the in-flight slot; the attempt still counts. */
export async function abandonGuestPhoto(eventId: string, photoId: string, guestId: string): Promise<void> {
  const changed = must(
    await db()
      .from('photos')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('id', photoId)
      .eq('event_id', eventId)
      .eq('guest_id', guestId)
      .eq('status', 'reserved')
      .select('id'),
  ) as { id: string }[]
  // A timed-out finalize may already have succeeded: never remove its accepted photo.
  if (changed.length > 0) await remove([photoPath(eventId, photoId), thumbPath(eventId, photoId)])
}

export async function joinState(event: EventRow, guestId: string): Promise<JoinState> {
  const settings = toSettings(event)
  const rows = must(
    await db()
      .from('photos')
      .select('id, status, created_at')
      .eq('event_id', event.id)
      .eq('guest_id', guestId)
      .order('created_at', { ascending: false })
      .limit(LIMITS.guestPhotoLimit.max + 20),
  ) as PhotoRow[]

  const now = Date.now()
  const inFlight = (row: PhotoRow) => row.status === 'reserved' && now - Date.parse(row.created_at) < IN_FLIGHT_MS
  const last = rows[0]
  const statusOf = (row: PhotoRow): GuestUploadStatus =>
    row.status === 'reserved' ? (inFlight(row) ? 'processing' : 'failed') : (row.status as GuestUploadStatus)

  return {
    event: {
      publicTitle: settings.publicTitle,
      publicSubtitle: settings.publicSubtitle,
      moderationMode: settings.moderationMode,
      allowCamera: settings.allowCamera,
      allowLibrary: settings.allowLibrary,
      uploadsStartAt: settings.uploadsStartAt,
      uploadsEndAt: settings.uploadsEndAt,
      cooldownSeconds: settings.guestCooldownSeconds,
      photoLimit: settings.guestPhotoLimit,
    },
    guest: {
      used: rows.length,
      nextAllowedAt: last ? new Date(Date.parse(last.created_at) + settings.guestCooldownSeconds * 1000).toISOString() : null,
      // Deleted photos simply disappear from the guest's list.
      uploads: rows
        .filter((row) => row.status !== 'deleted')
        .slice(0, 30)
        .map((row) => ({ id: row.id, status: statusOf(row) })),
    },
    serverTime: new Date().toISOString(),
  }
}

/**
 * Authoritative slideshow state. A similarity-group member is shown only
 * while its representative is not itself accepted, so near-duplicates rotate
 * once but stay downloadable. The show URL holder also receives the join URL
 * unless the host hid the invitation, because the screen displays it.
 */
export async function showSnapshot(
  event: EventRow,
  cached: ReadonlyMap<string, number>,
  shown: readonly string[],
): Promise<ShowSnapshot> {
  const settings = toSettings(event)
  const phase = eventPhase(settings)
  const display = {
    publicTitle: settings.publicTitle,
    publicSubtitle: settings.publicSubtitle,
    titleStyle: settings.titleStyle,
    subtitleStyle: settings.subtitleStyle,
    titleEffect: settings.titleEffect,
    subtitleEffect: settings.subtitleEffect,
    slideSeconds: settings.slideSeconds,
    inviteMode: settings.inviteMode,
    startsAt: settings.startsAt,
    endsAt: settings.endsAt,
  }
  const base = { phase, display, serverTime: new Date().toISOString() }
  if (phase !== 'live') return { ...base, joinUrl: null, photos: [] }

  if (shown.length > 0) must(await db().rpc('record_photo_displays', { p_event_id: event.id, p_ids: shown }))

  const rows = (await allRows((after, limit) => {
    const query = db()
      .from('photos')
      .select('id, group_id, display_count, last_shown_at, created_at')
      .eq('event_id', event.id)
      .eq('status', 'accepted')
      .order('id')
      .limit(limit)
    return after ? query.gt('id', after) : query
  })) as PhotoRow[]
  const accepted = new Set(rows.map((row) => row.id))
  const eligible = rows.filter((row) => !row.group_id || !accepted.has(row.group_id))

  const now = Date.now()
  const stale = eligible.filter((row) => (cached.get(row.id) ?? 0) - now < REFRESH_WITHIN_MS)
  const urls = await signReads(stale.map((row) => photoPath(event.id, row.id)))
  const fresh = new Map(stale.map((row, index) => [row.id, urls[index]]))
  const expiresAt = new Date(now + READ_URL_TTL_SECONDS * 1000).toISOString()

  const photos: ShowPhoto[] = eligible.flatMap((row) => {
    const url = fresh.get(row.id)
    if (url === null) return []
    return [
      {
        id: row.id,
        createdAt: iso(row.created_at),
        displayCount: row.display_count,
        lastShownAt: row.last_shown_at ? iso(row.last_shown_at) : null,
        ...(url ? { url, expiresAt } : {}),
      },
    ]
  })

  return {
    ...base,
    joinUrl: settings.inviteMode === 'hidden' ? null : `${env().appOrigin}/join#${event.join_token}`,
    photos,
  }
}
