import { db, must } from './db.js'
import { assignRetention } from './events.js'
import { photoPath, remove, removeEventObjects, thumbPath } from './storage.js'

const STALE_RESERVATION_MS = 24 * 60 * 60_000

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

  const expired = must(
    await db().from('events').select('id').lte('delete_after', new Date().toISOString()),
  ) as { id: string }[]
  for (const event of expired) await purgeEvent(event.id)

  // Reservations whose upload never finalized: drop any partial objects and
  // mark them failed so they keep counting toward the guest's allowance.
  const stale = must(
    await db()
      .from('photos')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('status', 'reserved')
      .lt('created_at', new Date(Date.now() - STALE_RESERVATION_MS).toISOString())
      .select('id, event_id'),
  ) as { id: string; event_id: string }[]
  await remove(stale.flatMap((photo) => [photoPath(photo.event_id, photo.id), thumbPath(photo.event_id, photo.id)]))

  return { purgedEvents: expired.length, failedReservations: stale.length }
}
