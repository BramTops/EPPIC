import { allRows, db, must } from './db.js'
import { assignRetention } from './events.js'
import { photoPath, remove, removeEventObjects, thumbPath } from './storage.js'

const STALE_RESERVATION_MS = 5 * 60_000

/** Deletes Storage objects first, then the event row (photos and grants cascade). */
export async function purgeEvent(eventId: string): Promise<void> {
  await removeEventObjects(eventId)
  must(await db().from('events').delete().eq('id', eventId))
}

/**
 * Daily housekeeping (Vercel Cron). Events past their deadline are already
 * invisible to every route, so a once-a-day physical cleanup is sufficient
 * and fits the Hobby plan's cron limit.
 */
export async function runMaintenance(): Promise<{ purgedEvents: number; failedReservations: number }> {
  await assignRetention()

  const expired = await allRows((after, limit) => {
    const query = db().from('events').select('id').lte('delete_after', new Date().toISOString()).order('id').limit(limit)
    return after ? query.gt('id', after) : query
  })
  for (const event of expired) await purgeEvent(event.id)

  // Reservations whose upload never finalized: drop any partial objects and
  // mark them failed so they keep counting toward the guest's allowance.
  const stale = await allRows((after, limit) => {
    const query = db().from('photos').select('id').eq('status', 'reserved')
      .lt('created_at', new Date(Date.now() - STALE_RESERVATION_MS).toISOString()).order('id').limit(limit)
    return after ? query.gt('id', after) : query
  })
  for (let index = 0; index < stale.length; index += 200) {
    must(await db().from('photos').update({ status: 'failed', updated_at: new Date().toISOString() })
      .in('id', stale.slice(index, index + 200).map((row) => row.id)).eq('status', 'reserved'))
  }
  // Repeat terminal-object cleanup, including failed/abandoned uploads and
  // previous Storage outages. Rows remain as minimal allowance/status records.
  const terminal = await allRows((after, limit) => {
    const query = db().from('photos').select('id, event_id').in('status', ['failed', 'rejected', 'deleted'])
      .order('id').limit(limit)
    return after ? query.gt('id', after) : query
  })
  await remove(terminal.flatMap((photo) => [photoPath(photo.event_id, photo.id), thumbPath(photo.event_id, photo.id)]))

  return { purgedEvents: expired.length, failedReservations: stale.length }
}
