import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { setTimeout } from 'node:timers/promises'

import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'
import { loadEnv } from 'vite'

import type { EventDetail, HostPhoto, JoinState, Reservation, ShowSnapshot } from '../shared/types.js'
import type { Endpoint } from '../server/http.js'

// Opt-in integration run, exclusively against the linked dev project. It
// creates disposable accounts directly: no email or invitation is sent.
Object.assign(process.env, loadEnv('development', process.cwd(), ''))
const project = readFileSync('supabase/.temp/project-ref', 'utf8').trim()
assert.equal(new URL(process.env.SUPABASE_URL!).hostname, `${project}.supabase.co`, 'Integration target must match the linked dev project.')
assert.notEqual(process.env.VITE_APP_ORIGIN, 'https://eppic.webnetics.nl', 'Production smoke mutations are forbidden.')
const runId = randomUUID()
const adminEmail = `smoke-admin-${runId}@example.invalid`
process.env.ADMIN_EMAILS = adminEmail
process.env.CRON_SECRET = randomUUID()
process.env.SENTRY_DSN = ''
const origin = process.env.VITE_APP_ORIGIN!
const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
const routes = Object.fromEntries(await Promise.all(['account', 'events', 'photos', 'uploads', 'join', 'show', 'export', 'admin', 'cron'].map(async (name) => [name, (await import(`../api/${name}.ts`)).default as Endpoint])))
const users: string[] = []
const events: string[] = []
const invitations: string[] = []
const browserFixture = 'node_modules/.tmp/eppic-browser-fixture.json'
const browserContinue = 'node_modules/.tmp/eppic-browser-continue'
let stage = 'setup'

async function call<T>(name: string, body?: Record<string, unknown>, token?: string, query = '', expected = 200): Promise<T> {
  const response = await routes[name]!.fetch(new Request(`${origin}/api/${name}${query}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }))
  const payload = await response.json()
  assert.equal(response.status, expected, `${stage}: ${name} expected ${expected}, got ${response.status} (${payload?.error?.code ?? 'ok'})`)
  return payload as T
}

async function account(label: string) {
  const email = label === 'admin' ? adminEmail : `smoke-${label}-${runId}@example.invalid`
  const password = `Eppic-${randomUUID()}!`
  const created = await db.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ok(!created.error && created.data.user, `${stage}: create test account`)
  users.push(created.data.user.id)
  if (label !== 'admin' && label !== 'outsider') {
    const invite = await db.from('host_invitations').insert({ email })
    assert.equal(invite.error, null)
    invitations.push(email)
  }
  const client = createClient(process.env.SUPABASE_URL!, process.env.VITE_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
  const signed = await client.auth.signInWithPassword({ email, password })
  assert.ok(!signed.error && signed.data.session, `${stage}: get test session`)
  return { id: created.data.user.id, email, token: signed.data.session.access_token, client }
}

async function put(url: string, bytes: Uint8Array) {
  const form = new FormData()
  form.append('cacheControl', '3600')
  form.append('', new Blob([Buffer.from(bytes)], { type: 'image/webp' }))
  const response = await fetch(url, { method: 'PUT', headers: { apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY!, 'x-upsert': 'false' }, body: form })
  assert.ok(response.ok, `${stage}: private storage transfer`)
}

async function step(name: string, action: () => Promise<void>) {
  stage = name
  await action()
  console.log(`PASS ${name}`)
}

try {
  const owner = await account('owner')
  const cohost = await account('cohost')
  const outsider = await account('outsider')
  const admin = await account('admin')
  let event!: EventDetail
  const guestId = randomUUID()
  let joinToken = ''
  let showToken = ''
  let photoId = ''
  const image = await sharp({ create: { width: 800, height: 450, channels: 3, background: '#35755b' } }).webp().toBuffer()
  const thumb = await sharp(image).resize(480, 270).webp().toBuffer()

  await step('authorization, invite-only gate and RLS', async () => {
    await call('events', undefined, undefined, '', 401)
    await call('account', undefined, outsider.token, '', 401)
    await call('account', undefined, owner.token)
    await call('account', undefined, admin.token)
    const direct = await owner.client.from('events').select('id')
    assert.ok(direct.error || direct.data?.length === 0, 'Browser must not read event tables directly.')
    await call('admin', undefined, owner.token, '?view=stats', 403)
  })

  await step('create, co-host access and owner-only grants', async () => {
    const start = Date.now() - 60_000
    const made = await call<{ id: string }>('events', {
      action: 'create', internalName: `Smoke ${runId.slice(0, 8)}`, publicTitle: 'Dev smoke test', timezone: 'Europe/Amsterdam',
      startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString(),
      uploadsStartAt: new Date(start).toISOString(), uploadsEndAt: new Date(start + 3_600_000).toISOString(), moderationMode: 'manual',
    }, owner.token)
    events.push(made.id)
    event = await call<EventDetail>('events', undefined, owner.token, `?id=${made.id}`)
    joinToken = new URL(event.joinUrl).hash.slice(1)
    showToken = new URL(event.showUrl).hash.slice(1)
    await call('events', { action: 'cohost', id: event.id, email: cohost.email, add: true }, owner.token)
    await call('account', undefined, cohost.token)
    const access = await call<EventDetail>('events', undefined, cohost.token, `?id=${event.id}`)
    assert.equal(access.role, 'cohost')
    await call('events', { action: 'cohost', id: event.id, email: outsider.email, add: true }, cohost.token, '', 403)
  })

  await step('guest reserve idempotency, WebP transfer and pending moderation', async () => {
    const target = { token: joinToken, guestId }
    const submissionId = randomUUID()
    const reserved = await call<Reservation>('uploads', { action: 'reserve', ...target, submissionId })
    photoId = reserved.photoId
    const retried = await call<Reservation>('uploads', { action: 'reserve', ...target, submissionId })
    assert.equal(retried.photoId, photoId)
    await put(reserved.uploadUrl!, image)
    await put(reserved.thumbUploadUrl!, thumb)
    const result = await call<{ status: string }>('uploads', { action: 'finalize', ...target, photoId, phash: 'ffffffffffffffff' })
    assert.equal(result.status, 'pending')
    const pending = await call<JoinState>('join', target)
    assert.equal(pending.guest.used, 1)
    assert.equal(pending.guest.uploads[0]?.status, 'pending')
    await call('uploads', { action: 'reserve', ...target, submissionId: randomUUID() }, undefined, '', 409)
    const show = await call<ShowSnapshot>('show', { token: showToken, cached: [], shown: [] })
    assert.equal(show.photos.length, 0)
  })

  await step('approve, similarity group and display accounting', async () => {
    await call('photos', { action: 'moderate', eventId: event.id, ids: [photoId], moderation: 'accept' }, cohost.token)
    const reserved = await call<Reservation>('uploads', { action: 'reserve', eventId: event.id, submissionId: randomUUID() }, owner.token)
    await put(reserved.uploadUrl!, image)
    await put(reserved.thumbUploadUrl!, thumb)
    const ready = await call<{ status: string }>('uploads', { action: 'finalize', eventId: event.id, photoId: reserved.photoId, phash: '0000000000000000' }, owner.token)
    assert.equal(ready.status, 'accepted')
    const photos = await call<HostPhoto[]>('photos', undefined, owner.token, `?eventId=${event.id}`)
    assert.equal(photos.length, 2)
    assert.equal(photos.filter((photo) => photo.groupId).length, 1, 'Similarity must use decoded content rather than supplied client hash.')
    const show = await call<ShowSnapshot>('show', { token: showToken, cached: [], shown: [] })
    assert.equal(show.photos.length, 1)
    const next = await call<ShowSnapshot>('show', { token: showToken, cached: show.photos.map(({ id, expiresAt }) => ({ id, expiresAt })), shown: [show.photos[0]!.id] })
    assert.equal(next.photos[0]?.displayCount, 1)
    assert.equal(next.photos[0]?.url, undefined)
    const member = photos.find((photo) => photo.groupId)!
    await call('photos', { action: 'regroup', eventId: event.id, photoId: member.id, regroup: 'separate' }, owner.token)
    assert.equal((await call<ShowSnapshot>('show', { token: showToken, cached: [], shown: [] })).photos.length, 2)
  })

  await step('availability, token rotation and admin suspension', async () => {
    await call('events', { action: 'update', id: event.id, enabled: false }, owner.token)
    await call('join', { token: joinToken, guestId }, undefined, '', 404)
    await call('events', { action: 'update', id: event.id, enabled: true }, owner.token)
    event = await call<EventDetail>('events', { action: 'rotate', id: event.id, link: 'join' }, owner.token)
    await call('join', { token: joinToken, guestId }, undefined, '', 404)
    joinToken = new URL(event.joinUrl).hash.slice(1)
    await call('join', { token: joinToken, guestId })
    await call('admin', { action: 'suspend', userId: cohost.id }, admin.token)
    await call('events', undefined, cohost.token, `?id=${event.id}`, 403)
    await call('admin', { action: 'restore', userId: cohost.id }, admin.token)
    await call('admin', undefined, admin.token, '?view=stats&months=3')
  })

  if (process.argv.includes('--browser')) {
    mkdirSync('node_modules/.tmp', { recursive: true })
    rmSync(browserContinue, { force: true })
    const session = (await owner.client.auth.getSession()).data.session
    writeFileSync(browserFixture, JSON.stringify({ storageKey: `sb-${project}-auth-token`, session, eventId: event.id, joinUrl: event.joinUrl, showUrl: event.showUrl }))
    console.log('BROWSER_FIXTURE_READY. Create node_modules/.tmp/eppic-browser-continue to finish and clean up.')
    while (!existsSync(browserContinue)) await setTimeout(500)
  }

  await step('end, schedule lock, export and ticket revocation', async () => {
    await call('photos', { action: 'export', eventId: event.id }, owner.token, '', 409)
    event = await call<EventDetail>('events', { action: 'end', id: event.id }, owner.token)
    assert.ok(event.deleteAfter)
    await call('events', { action: 'update', id: event.id, startsAt: new Date().toISOString() }, owner.token, '', 409)
    const { url } = await call<{ url: string }>('photos', { action: 'export', eventId: event.id }, owner.token)
    const zip = await routes.export!.fetch(new Request(new URL(url, origin)))
    assert.equal(zip.status, 200)
    assert.ok(zip.headers.get('content-disposition')?.endsWith('.zip"'))
    const bytes = new Uint8Array(await zip.arrayBuffer())
    assert.equal(new DataView(bytes.buffer).getUint32(0, true), 0x04034b50)
    assert.ok(Buffer.from(bytes).includes(Buffer.from('photo-0002.webp')), 'ZIP includes both accepted photos.')
    await call('admin', { action: 'suspend', userId: owner.id }, admin.token)
    assert.equal((await routes.export!.fetch(new Request(new URL(url, origin)))).status, 403)
    await call('admin', { action: 'restore', userId: owner.id }, admin.token)
    await call('cron', undefined, undefined, '', 401)
  })
  console.log('Dev integration passed. Disposable fixtures are being removed.')
} catch (error) {
  // Assertions use only fixed labels/statuses; never include request payloads.
  const reason = error instanceof Error ? error.message.split('\n')[0] : 'Unexpected error'
  throw new Error(`Dev integration failed during: ${stage}. ${reason}`, { cause: error })
} finally {
  rmSync(browserFixture, { force: true })
  rmSync(browserContinue, { force: true })
  const { purgeEvent } = await import('../server/maintenance.js')
  const failures: string[] = []
  for (const id of events) await purgeEvent(id).catch(() => failures.push('event cleanup'))
  if (invitations.length) {
    const result = await db.from('host_invitations').delete().in('email', invitations)
    if (result.error) failures.push('invitation cleanup')
  }
  for (const id of users) {
    const result = await db.auth.admin.deleteUser(id)
    if (result.error) failures.push('account cleanup')
  }
  assert.equal(failures.length, 0, 'Dev fixture cleanup must finish successfully.')
}
