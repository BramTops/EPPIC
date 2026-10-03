import { createHmac, timingSafeEqual } from 'node:crypto'

import { downloadZip } from 'client-zip'

import { eventPhase } from '../shared/rules.js'
import type { Host } from './auth.js'
import { allRows, db } from './db.js'
import { env } from './env.js'
import { type EventAccess, toSettings } from './events.js'
import { HttpError } from './http.js'
import { photoPath, signReads } from './storage.js'

// Export tickets are stateless HMACs bound to account, event and a 60-second
// expiry. The download URL therefore carries no Supabase session, service key
// or event token, and no ticket table needs cleaning up.
const TICKET_TTL_MS = 60_000

type Ticket = Readonly<{ userId: string; email: string; eventId: string; expiresAt: number }>

const sign = (payload: string) =>
  createHmac('sha256', `eppic-export:${env().supabaseSecretKey}`).update(payload).digest('base64url')

export function assertExportable(access: EventAccess): void {
  if (eventPhase(toSettings(access.row)) !== 'ended') {
    throw new HttpError(409, 'export_unavailable', 'The collection can be downloaded after the event ends.')
  }
}

export function createTicket(host: Host, eventId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ userId: host.id, email: host.email, eventId, expiresAt: Date.now() + TICKET_TTL_MS }),
  ).toString('base64url')
  return `${payload}.${sign(payload)}`
}

export function readTicket(value: string | null): Ticket {
  const [payload, signature] = (value ?? '').split('.')
  const expected = payload ? Buffer.from(sign(payload)) : null
  if (!payload || !signature || !expected || expected.length !== signature.length || !timingSafeEqual(expected, Buffer.from(signature))) {
    throw new HttpError(401, 'unauthorized', 'This download link is not valid.')
  }
  const ticket = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Ticket
  if (ticket.expiresAt < Date.now()) throw new HttpError(401, 'unauthorized', 'This download link expired.')
  return ticket
}

/**
 * Streams accepted photos (including suppressed near-duplicates) as a STORE
 * ZIP. Photos are fetched one at a time as the client reads, so memory stays
 * bounded; WebP is already compressed, so no deflate is spent on it.
 */
export async function exportResponse(access: EventAccess): Promise<Response> {
  const rows = (await allRows((after, limit) => {
    const query = db()
      .from('photos')
      .select('id, byte_size, created_at')
      .eq('event_id', access.row.id)
      .eq('status', 'accepted')
      .order('id')
      .limit(limit)
    return after ? query.gt('id', after) : query
  })) as { id: string; byte_size: number; created_at: string }[]
  rows.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id))

  const files = rows.map((row, index) => ({
    id: row.id,
    name: `photo-${String(index + 1).padStart(4, '0')}.webp`,
    lastModified: new Date(row.created_at),
    size: row.byte_size,
  }))

  async function* entries() {
    for (let start = 0; start < files.length; start += 50) {
      const batch = files.slice(start, start + 50)
      const urls = await signReads(batch.map((file) => photoPath(access.row.id, file.id)))
      for (const [index, file] of batch.entries()) {
        const response = await fetch(urls[index] ?? '')
        if (!response.ok || !response.body) throw new Error('export_object_missing')
        yield { name: file.name, lastModified: file.lastModified, size: file.size, input: response }
      }
    }
  }

  const zip = downloadZip(entries(), { metadata: files })
  const filename = `${String(access.row.internal_name).replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'eppic'}-photos.zip`
  const headers = new Headers(zip.headers)
  headers.set('content-disposition', `attachment; filename="${filename}"`)
  headers.set('cache-control', 'no-store')
  return new Response(zip.body, { status: 200, headers })
}
