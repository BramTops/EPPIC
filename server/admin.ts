import type { AdminDay, AdminEvent, AdminHost, AdminInvitation, AdminRange, AdminStats } from '../shared/types.js'
import { allRows, db, must } from './db.js'
import { env } from './env.js'
import { invalid, notFound } from './http.js'
import { purgeEvent } from './maintenance.js'

const iso = (value: string | null | undefined) => (value ? new Date(value).toISOString() : null)
// A ban blocks sign-in and token refresh; the API also checks the profile.
const BAN_FOREVER = '876000h'

function since(months: AdminRange): string {
  const start = new Date()
  start.setMonth(start.getMonth() - months)
  return start.toISOString()
}

export async function stats(months: AdminRange): Promise<AdminStats> {
  const result = must(await db().rpc('admin_stats', { p_since: since(months) })) as Omit<AdminStats, 'storageQuotaBytes'>
  return { ...result, storageQuotaBytes: env().storageQuotaBytes }
}

/** Photo activity per UTC day over the same period and source as stats(). */
export async function daily(months: AdminRange): Promise<AdminDay[]> {
  return must(await db().rpc('admin_daily', { p_since: since(months) })) as AdminDay[]
}

/** Number of events each given account owns. */
async function ownedEventCounts(userIds: readonly string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  if (userIds.length === 0) return counts
  const rows = await allRows((after, limit) => {
    const query = db().from('events').select('id, owner_id').in('owner_id', userIds).order('id').limit(limit)
    return after ? query.gt('id', after) : query
  }) as { id: string; owner_id: string }[]
  for (const row of rows) counts.set(row.owner_id, (counts.get(row.owner_id) ?? 0) + 1)
  return counts
}

export async function hosts(search: string): Promise<AdminHost[]> {
  let query = db()
    .from('profiles')
    .select('user_id, email, created_at, last_seen_at, suspended_at, deleted_at')
    .order('created_at', { ascending: false })
    .limit(100)
  if (search) query = query.ilike('email', `%${search.replace(/[%_\\]/g, '\\$&')}%`)
  const rows = must(await query) as Record<string, string | null>[]
  const eventCounts = await ownedEventCounts(rows.map((row) => row.user_id!))
  return rows.map((row) => ({
    userId: row.user_id!,
    email: row.email!,
    createdAt: iso(row.created_at)!,
    lastSeenAt: iso(row.last_seen_at)!,
    suspendedAt: iso(row.suspended_at),
    deletedAt: iso(row.deleted_at),
    eventCount: eventCounts.get(row.user_id!) ?? 0,
  }))
}

async function emailsById(ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))]
  if (unique.length === 0) return new Map()
  const rows = must(await db().from('profiles').select('user_id, email').in('user_id', unique)) as {
    user_id: string
    email: string
  }[]
  return new Map(rows.map((row) => [row.user_id, row.email]))
}

export async function invitations(): Promise<AdminInvitation[]> {
  const rows = must(
    await db().from('host_invitations').select('*').order('created_at', { ascending: false }).limit(200),
  ) as Record<string, string | null>[]
  const inviters = await emailsById(rows.map((row) => row.invited_by ?? null))
  return rows.map((row) => ({
    email: row.email!,
    invitedBy: row.invited_by ? (inviters.get(row.invited_by) ?? null) : null,
    createdAt: iso(row.created_at)!,
    acceptedAt: iso(row.accepted_at),
    revokedAt: iso(row.revoked_at),
  }))
}

/** Recent events with photo totals and the number of distinct anonymous guests. */
export async function events(): Promise<AdminEvent[]> {
  const rows = must(
    await db()
      .from('events')
      .select('id, internal_name, owner_id, starts_at, ends_at, enabled')
      .order('starts_at', { ascending: false })
      .limit(100),
  ) as Record<string, string | boolean>[]
  const ids = rows.map((row) => row.id as string)
  const [owners, photos] = await Promise.all([
    emailsById(rows.map((row) => row.owner_id as string)),
    ids.length > 0
      ? allRows((after, limit) => {
          const query = db().from('photos').select('id, event_id, guest_id').in('event_id', ids)
            .neq('status', 'reserved').order('id').limit(limit)
          return after ? query.gt('id', after) : query
        })
      : null,
  ])
  const photoRows = photos ? (photos as { event_id: string; guest_id: string | null }[]) : []

  return rows.map((row) => {
    const own = photoRows.filter((photo) => photo.event_id === row.id)
    return {
      id: row.id as string,
      internalName: row.internal_name as string,
      ownerEmail: owners.get(row.owner_id as string) ?? null,
      startsAt: iso(row.starts_at as string)!,
      endsAt: iso(row.ends_at as string)!,
      enabled: row.enabled as boolean,
      photoCount: own.length,
      guestCount: new Set(own.map((photo) => photo.guest_id).filter(Boolean)).size,
    }
  })
}

export async function setSuspended(userId: string, suspended: boolean): Promise<void> {
  const profile = must(
    await db().from('profiles').select('email').eq('user_id', userId).maybeSingle(),
  ) as { email: string } | null
  if (!profile) throw notFound('Host not found.')
  if (env().adminEmails.has(profile.email)) throw invalid('Administrators cannot be suspended.')

  const updated = must(
    await db()
      .from('profiles')
      .update({ suspended_at: suspended ? new Date().toISOString() : null })
      .eq('user_id', userId)
      .is('deleted_at', null)
      .select('user_id'),
  ) as unknown[]
  if (updated.length === 0) throw notFound('Host not found.')
  const { error } = await db().auth.admin.updateUserById(userId, { ban_duration: suspended ? BAN_FOREVER : 'none' })
  if (error) throw error
}

/**
 * Soft-deletes an account: owned events and all their photos and objects are
 * purged immediately, co-host grants and upload attribution elsewhere are
 * removed, and the account can no longer sign in. Photos the account uploaded
 * to other owners' events stay with those events.
 */
export async function deleteAccount(userId: string): Promise<void> {
  const profile = must(await db().from('profiles').select('email').eq('user_id', userId).maybeSingle()) as {
    email: string
  } | null
  if (!profile) throw notFound('Host not found.')
  if (env().adminEmails.has(profile.email)) throw invalid('Administrators cannot be deleted.')

  // Block access before the potentially slow Storage purge. Event insertion
  // locks this same profile row, so the following owned-event snapshot is complete.
  must(await db().from('profiles')
    .update({ deleted_at: new Date().toISOString(), suspended_at: null })
    .eq('user_id', userId).is('deleted_at', null))
  const owned = await allRows((after, limit) => {
    const query = db().from('events').select('id').eq('owner_id', userId).order('id').limit(limit)
    return after ? query.gt('id', after) : query
  })
  for (const event of owned) await purgeEvent(event.id)

  must(await db().from('event_cohosts').delete().eq('email', profile.email))
  must(await db().from('photos').update({ uploader_id: null, uploader_email: null }).eq('uploader_id', userId))
  const { error } = await db().auth.admin.updateUserById(userId, { ban_duration: BAN_FOREVER })
  if (error) throw error
}

export async function revokeInvitation(email: string): Promise<void> {
  must(
    await db()
      .from('host_invitations')
      .update({ revoked_at: new Date().toISOString() })
      .eq('email', email)
      .is('revoked_at', null),
  )
}

export async function setEventEnabled(eventId: string, enabled: boolean): Promise<void> {
  must(await db().from('events').update({ enabled, updated_at: new Date().toISOString() }).eq('id', eventId))
}
