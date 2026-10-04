import assert from 'node:assert/strict'
import test from 'node:test'

import sharp from 'sharp'

import exportEndpoint from '../api/export.js'
import { deleteAccount, setSuspended } from '../server/admin.js'
import { allRows } from '../server/db.js'
import { createEvent, endEvent, eventByToken, type EventAccess } from '../server/events.js'
import { createTicket } from '../server/export.js'
import { runMaintenance } from '../server/maintenance.js'
import { abandonGuestPhoto, finalizePhoto } from '../server/photos.js'
import { inspectWebp, validateWebp } from '../server/webp.js'

// Every provider call in this suite is intercepted; no real keys or remote data.
process.env.SUPABASE_URL = 'https://backend-test.invalid'
process.env.SUPABASE_SECRET_KEY = 'sb_secret_backend_test'
process.env.VITE_APP_ORIGIN = 'https://app-test.invalid'
delete process.env.SENTRY_DSN

const eventId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const photoId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const guestId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const host = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', email: 'host@example.invalid', isAdmin: false }
const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
})

test('keyset pagination reads past the provider cap without losing rows after deletion', async () => {
  let source = Array.from({ length: 2505 }, (_, index) => ({ id: String(index + 1).padStart(5, '0') }))
  let calls = 0
  const rows = await allRows(async (after, limit) => {
    if (calls++ === 1) source = source.slice(100)
    return { data: source.filter((row) => after === null || row.id > after).slice(0, limit), error: null }
  })
  assert.equal(calls, 3)
  assert.equal(rows.length, 2505)
  assert.equal(new Set(rows.map((row) => row.id)).size, 2505)
  assert.equal(rows.at(-1)?.id, '02505')
})

test('pagination fails rather than returning a partial collection after a provider error', async () => {
  const failure = new Error('provider unavailable')
  await assert.rejects(allRows(async () => ({ data: null, error: failure })), failure)
})

function container(chunks: readonly Readonly<{ id: string; data: Buffer }>[]): Buffer {
  const body = Buffer.concat(chunks.map(({ id, data }) => {
    const header = Buffer.alloc(8)
    header.write(id)
    header.writeUInt32LE(data.length, 4)
    return Buffer.concat([header, data, ...(data.length % 2 ? [Buffer.alloc(1)] : [])])
  }))
  const header = Buffer.alloc(12)
  header.write('RIFF')
  header.writeUInt32LE(body.length + 4, 4)
  header.write('WEBP', 8)
  return Buffer.concat([header, body])
}

test('WebP validation rejects empty bitstreams and inconsistent extended dimensions', async () => {
  const empty = container([{ id: 'VP8X', data: Buffer.alloc(10) }, { id: 'VP8 ', data: Buffer.alloc(0) }])
  assert.equal(inspectWebp(empty), null)

  const frame = Buffer.alloc(10)
  frame.set([0x9d, 0x01, 0x2a], 3)
  frame.writeUInt16LE(12, 6)
  frame.writeUInt16LE(6, 8)
  const mismatched = container([{ id: 'VP8X', data: Buffer.alloc(10) }, { id: 'VP8 ', data: frame }])
  assert.equal(inspectWebp(mismatched), null)

  // A valid-looking RIFF header alone is insufficient: actual pixels must decode.
  const truncatedPixels = container([{ id: 'VP8 ', data: frame }])
  assert.deepEqual(inspectWebp(truncatedPixels), { width: 12, height: 6 })
  assert.equal(await validateWebp(truncatedPixels, { width: 480, height: 480 }), null)
})

test('server decodes pixels, enforces dimensions and fingerprints visual content', async () => {
  const width = 36
  const height = 24
  const pixels = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) pixels.fill(Math.round(x / (width - 1) * 255), (y * width + x) * 3, (y * width + x + 1) * 3)
  }
  const photo = await sharp(pixels, { raw: { width, height, channels: 3 } }).webp({ quality: 82 }).toBuffer()
  const flipped = await sharp(photo).flop().webp({ quality: 82 }).toBuffer()
  const first = await validateWebp(photo, { width: 3840, height: 2160 }, true)
  const repeat = await validateWebp(photo, { width: 3840, height: 2160 }, true)
  const second = await validateWebp(flipped, { width: 3840, height: 2160 }, true)
  assert.ok(first)
  assert.deepEqual({ width: first.width, height: first.height }, { width, height })
  assert.equal(first.phash, repeat?.phash)
  assert.notEqual(first.phash, second?.phash)
  assert.match(first.phash!, /^-?\d+$/)
  assert.equal(await validateWebp(photo, { width: 20, height: 20 }), null)
})

test('WebP inspection rejects source metadata even when pixels are valid', async () => {
  const photo = await sharp({ create: { width: 24, height: 16, channels: 3, background: 'red' } }).webp().toBuffer()
  const metadata = Buffer.from('private GPS data')
  const extra = Buffer.alloc(8 + metadata.length)
  extra.write('EXIF')
  extra.writeUInt32LE(metadata.length, 4)
  metadata.copy(extra, 8)
  const bytes = Buffer.concat([photo, extra])
  bytes.writeUInt32LE(bytes.length - 8, 4)
  assert.equal(inspectWebp(bytes), null)
  assert.equal(await validateWebp(bytes, { width: 3840, height: 2160 }), null)
})

test('extended WebP with transparency remains decodable after strict canvas checks', async () => {
  const photo = await sharp({ create: { width: 37, height: 19, channels: 4, background: '#ff000080' } }).webp().toBuffer()
  assert.ok(photo.includes(Buffer.from('VP8X')))
  assert.deepEqual(inspectWebp(photo), { width: 37, height: 19 })
  const decoded = await validateWebp(photo, { width: 480, height: 480 })
  assert.ok(decoded)
})

test('finalization ignores the client fingerprint and sends a hash derived from decoded pixels', async (context) => {
  const photo = await sharp({ create: { width: 24, height: 16, channels: 3, background: 'red' } }).webp().toBuffer()
  const expected = await validateWebp(photo, { width: 3840, height: 2160 }, true)
  let submittedHash: unknown
  context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.pathname === '/rest/v1/photos') return jsonResponse([{ status: 'reserved' }])
    if (url.pathname.startsWith('/storage/v1/object/')) return new Response(photo, { headers: { 'content-type': 'image/webp' } })
    if (url.pathname === '/rest/v1/rpc/finalize_photo') {
      const body = await request.json() as Record<string, unknown>
      submittedHash = body.p_phash
      return jsonResponse('accepted')
    }
    throw new Error(`Unexpected provider request: ${url.pathname}`)
  })
  assert.equal(await finalizePhoto(eventId, photoId, '-123456789', guestId), 'accepted')
  assert.equal(submittedHash, expected?.phash)
  assert.notEqual(submittedHash, '-123456789')
})

test('abandon removes partial objects but preserves an upload whose finalize already succeeded', async (context) => {
  let changed = true
  const removed: string[][] = []
  context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.pathname === '/rest/v1/photos' && request.method === 'PATCH') return jsonResponse(changed ? [{ id: photoId }] : [])
    if (url.pathname === '/storage/v1/object/event-photos' && request.method === 'DELETE') {
      removed.push((await request.json() as { prefixes: string[] }).prefixes)
      return jsonResponse([])
    }
    throw new Error(`Unexpected provider request: ${url.pathname}`)
  })
  await abandonGuestPhoto(eventId, photoId, guestId)
  assert.deepEqual(removed[0], [`events/${eventId}/${photoId}.webp`, `events/${eventId}/${photoId}.thumb.webp`])
  changed = false
  await abandonGuestPhoto(eventId, photoId, guestId)
  assert.equal(removed.length, 1)
})

test('maintenance retries terminal-object cleanup after a previous Storage outage', async (context) => {
  let removals = 0
  context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.pathname === '/rest/v1/rpc/assign_event_retention') return jsonResponse(null)
    if (url.pathname === '/rest/v1/events') return jsonResponse([])
    if (url.pathname === '/rest/v1/photos') {
      return jsonResponse(url.searchParams.get('status')?.startsWith('in.') ? [{ id: photoId, event_id: eventId }] : [])
    }
    if (url.pathname === '/storage/v1/object/event-photos' && request.method === 'DELETE') {
      removals += 1
      if (removals === 1) return jsonResponse({ message: 'Temporary outage' }, 503)
      assert.equal((await request.json() as { prefixes: string[] }).prefixes.length, 2)
      return jsonResponse([])
    }
    throw new Error(`Unexpected provider request: ${url.pathname}`)
  })
  await assert.rejects(runMaintenance())
  assert.deepEqual(await runMaintenance(), { purgedEvents: 0, failedReservations: 0 })
  assert.equal(removals, 2)
})

test('an export ticket stops working immediately after its account is suspended', async (context) => {
  let eventReads = 0
  const ticket = createTicket(host, eventId)
  context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(new Request(input, init).url)
    if (url.pathname === '/rest/v1/profiles') return jsonResponse([{ email: host.email, suspended_at: new Date().toISOString(), deleted_at: null }])
    if (url.pathname === '/rest/v1/events') eventReads += 1
    throw new Error(`Unexpected provider request: ${url.pathname}`)
  })
  const response = await exportEndpoint.fetch(new Request(`https://app-test.invalid/api/export?ticket=${ticket}`))
  assert.equal(response.status, 403)
  assert.equal((await response.json() as { error: { code: string } }).error.code, 'suspended')
  assert.equal(eventReads, 0)
})

test('account deletion blocks the profile before taking the owned-event snapshot', async (context) => {
  const operations: string[] = []
  context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    operations.push(`${request.method} ${url.pathname}`)
    if (url.pathname === '/rest/v1/profiles' && request.method === 'GET') return jsonResponse([{ email: host.email }])
    if (url.pathname.startsWith('/rest/v1/')) return jsonResponse([])
    if (url.pathname === `/auth/v1/admin/users/${host.id}`) return jsonResponse({ id: host.id, email: host.email })
    throw new Error(`Unexpected provider request: ${url.pathname}`)
  })
  await deleteAccount(host.id)
  assert.ok(operations.indexOf('PATCH /rest/v1/profiles') < operations.indexOf('GET /rest/v1/events'))
})

test('setSuspended and deleteAccount reject modifying an administrator', async (context) => {
  context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === 'string' ? input : (input as Request).url)
    if (url.pathname === '/rest/v1/profiles') return jsonResponse([{ email: 'bramtops@outlook.com' }])
    throw new Error(`Unexpected provider request: ${url.pathname}`)
  })
  await assert.rejects(setSuspended(host.id, true), (error: unknown) => typeof error === 'object' && error !== null && 'status' in error && error.status === 400)
  await assert.rejects(deleteAccount(host.id), (error: unknown) => typeof error === 'object' && error !== null && 'status' in error && error.status === 400)
})

test('the event owner insertion guard becomes a useful access error', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => jsonResponse({ code: '42501', message: 'event_owner_inactive' }, 403))
  await assert.rejects(createEvent(host, {
    internalName: 'Party', timezone: 'UTC', startsAt: new Date(Date.now() - 60_000).toISOString(),
    endsAt: new Date(Date.now() + 3_600_000).toISOString(),
  }), (error: unknown) => typeof error === 'object' && error !== null && 'status' in error && error.status === 403)
})

test('end-now calls the atomic retention operation with the configured quota', async (context) => {
  let body: Record<string, unknown> | undefined
  context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    assert.equal(new URL(request.url).pathname, '/rest/v1/rpc/end_event')
    body = await request.json() as Record<string, unknown>
    return jsonResponse(true)
  })
  const start = new Date(Date.now() - 60_000).toISOString()
  const end = new Date(Date.now() + 3_600_000).toISOString()
  await endEvent({ role: 'owner', row: {
    id: eventId, owner_id: host.id, join_token: 'a'.repeat(43), show_token: 'b'.repeat(43), delete_after: null,
    starts_at: start, ends_at: end, uploads_start_at: start, uploads_end_at: end,
  } } as EventAccess)
  assert.equal(body?.p_event_id, eventId)
  assert.ok(typeof body?.p_quota_bytes === 'number' && body.p_quota_bytes > 0)
})

test('an overdue event stays inaccessible even when cron never assigned retention', async (context) => {
  let requests = 0
  context.mock.method(globalThis, 'fetch', async () => {
    requests += 1
    return jsonResponse([{
      id: eventId, owner_id: host.id, delete_after: null,
      ends_at: new Date(Date.now() - 8 * 86_400_000).toISOString(),
    }])
  })
  await assert.rejects(eventByToken('join_token', 'a'.repeat(43)),
    (error: unknown) => typeof error === 'object' && error !== null && 'status' in error && error.status === 404)
  assert.equal(requests, 1)
})
