import assert from 'node:assert/strict'
import { test } from 'node:test'

import { bearerToken } from '../server/auth.js'
import { env } from '../server/env.js'
import { endpoint, formatFailure, HttpError } from '../server/http.js'
import * as read from '../server/validate.js'
import { eventPhase, fitWithin, hostUploadOpen, LIMITS, scheduleIssue, uploadPhase } from '../shared/rules.js'
import { historySize, pickNextSlide } from '../shared/scheduler.js'
import { scrub } from '../src/lib/sentry.js'
import { formatCountdown, fromLocalInput, toLocalInput } from '../src/lib/time.js'

const now = Date.parse('2026-10-03T12:00:00Z')
const schedule = {
  startsAt: new Date(now).toISOString(),
  endsAt: new Date(now + 60 * 60_000).toISOString(),
  uploadsStartAt: new Date(now).toISOString(),
  uploadsEndAt: new Date(now + 60 * 60_000).toISOString(),
}

test('schedule boundaries agree between slideshow, upload and host preload', () => {
  assert.equal(eventPhase(schedule, now - 1), 'upcoming')
  assert.equal(eventPhase(schedule, now), 'live')
  assert.equal(eventPhase(schedule, Date.parse(schedule.endsAt)), 'ended')
  assert.equal(uploadPhase(schedule, Date.parse(schedule.uploadsEndAt)), 'closed')
  assert.equal(hostUploadOpen(schedule, now - LIMITS.hostPreloadDays * 86_400_000), true)
  assert.equal(hostUploadOpen(schedule, now - LIMITS.hostPreloadDays * 86_400_000 - 1), false)
  assert.equal(hostUploadOpen(schedule, Date.parse(schedule.endsAt)), false)
})

test('schedule validation enforces duration, nested windows and creation horizon', () => {
  assert.equal(scheduleIssue(schedule, true, now), null)
  assert.equal(scheduleIssue({ ...schedule, endsAt: new Date(now + 13 * 60 * 60_000).toISOString() }, false, now), 'duration')
  assert.equal(scheduleIssue({ ...schedule, uploadsStartAt: new Date(now - 1).toISOString() }, false, now), 'upload_window')
  const future = Object.fromEntries(Object.entries(schedule).map(([key, iso]) => [key, new Date(Date.parse(iso) + 57 * 86_400_000).toISOString()])) as typeof schedule
  assert.equal(scheduleIssue(future, true, now), 'too_far_ahead')
  assert.equal(scheduleIssue({ ...schedule, startsAt: 'nonsense' }, false, now), 'invalid_time')
  assert.equal(scheduleIssue(schedule, true, Date.parse(schedule.endsAt)), 'already_ended')
})

test('normalization boxes preserve orientation and never upscale', () => {
  assert.deepEqual(fitWithin(8000, 6000, { width: 3840, height: 2160 }), { width: 2880, height: 2160 })
  assert.deepEqual(fitWithin(6000, 8000, { width: 3840, height: 2160 }), { width: 1620, height: 2160 })
  assert.deepEqual(fitWithin(200, 100, { width: 480, height: 480 }), { width: 200, height: 100 })
})

test('scheduler avoids recent repeats and fairness picks neglected photos', () => {
  const photos = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, createdAt: schedule.startsAt, displayCount: i, lastShownAt: null }))
  assert.equal(historySize(4), 2)
  assert.equal(pickNextSlide([], [], now, () => 0), null)
  assert.equal(pickNextSlide(photos, ['c', 'd'], now, () => 0), 'a')
  for (const value of [0, 0.4, 0.9, 0.999]) assert.ok(!['c', 'd'].includes(pickNextSlide(photos, ['c', 'd'], now, () => value)!))
  assert.equal(pickNextSlide(photos.slice(0, 2), ['a'], now, () => 0.8), 'b')
})

test('freshness lane prefers recent uploads while keeping older ones eligible', () => {
  const photos = [
    { id: 'old', createdAt: new Date(now - 86_400_000).toISOString(), displayCount: 0, lastShownAt: null },
    { id: 'new', createdAt: schedule.startsAt, displayCount: 0, lastShownAt: null },
  ]
  let step = 0
  assert.equal(pickNextSlide(photos, [], now, () => [0.9, 0.2][step++]!), 'new')
})

test('time conversions round-trip across zones and reject DST gaps', () => {
  for (const zone of ['Europe/Amsterdam', 'America/New_York', 'Asia/Kolkata']) {
    for (const iso of ['2026-01-03T12:00:00Z', '2026-07-03T12:00:00Z']) {
      assert.equal(fromLocalInput(toLocalInput(iso, zone), zone).toISOString(), new Date(iso).toISOString())
    }
  }
  assert.throws(() => fromLocalInput('2026-03-29T02:30', 'Europe/Amsterdam'), RangeError)
  assert.throws(() => fromLocalInput('2026-02-30T10:00', 'Europe/Amsterdam'), RangeError)
  assert.throws(() => fromLocalInput('', 'UTC'), RangeError)
  assert.equal(formatCountdown(-10), '0:00')
  assert.equal(formatCountdown(3_909_000), '1:05:09')
})

test('validation rejects malformed identifiers and handles unsigned 64-bit hashes', () => {
  assert.throws(() => read.uuid('../photos', 'id'), HttpError)
  assert.throws(() => read.token('short'), HttpError)
  assert.throws(() => read.timezone('Not/A_Zone'), HttpError)
  assert.equal(read.email('  HOST@EXAMPLE.COM '), 'host@example.com')
  assert.equal(read.phash('ffffffffffffffff'), '-1')
  assert.equal(bearerToken(new Request('https://example.com', { headers: { authorization: 'bEaReR token' } })), 'token')
  assert.equal(bearerToken(new Request('https://example.com', { headers: { authorization: 'Bearer one two' } })), null)
})

test('structured failure logs never include provider messages or unsafe codes', () => {
  const output = formatFailure('request', 'POST /api/photos', { code: 'secret token=abc', message: 'host@example.com signedUrl' })
  assert.deepEqual(JSON.parse(output), { outcome: 'error', operation: 'POST /api/photos', requestId: 'request', category: 'unexpected' })
  assert.equal(JSON.parse(formatFailure('r', 'operation', { code: '23505' })).category, '23505')
})

test('Sentry drops identity, request contents and URL capabilities', () => {
  const event = scrub({
    type: undefined,
    user: { email: 'private@example.com' },
    request: { url: 'https://example.com/show#secret', headers: { authorization: 'Bearer secret' }, data: 'secret', cookies: { private: 'cookie' }, query_string: 'ticket=secret' },
    breadcrumbs: [{ data: { to: '/join#secret', url: '/api/export?ticket=secret' } }],
  })
  assert.equal(event.user, undefined)
  assert.deepEqual(event.request, { url: 'https://example.com/show' })
  assert.deepEqual(event.breadcrumbs?.[0]?.data, { to: '/join', url: '/api/export' })
})

test('environment validation is explicit and keeps optional controls separate', () => {
  assert.throws(() => env({}), /Invalid server environment/)
  const value = env({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'server-test', VITE_APP_ORIGIN: 'https://example.com', ADMIN_EMAILS: ' ADMIN@EXAMPLE.COM ' })
  assert.ok(value.adminEmails.has('admin@example.com'))
  assert.ok(value.adminEmails.has('bramtops@outlook.com'))
  assert.equal(value.cronSecret, null)
  assert.throws(() => env({ SUPABASE_URL: 'https://example.com/path', SUPABASE_SECRET_KEY: 'server-test', VITE_APP_ORIGIN: 'https://example.com' }), /without a path/)
})

test('HTTP factory rejects methods, malformed JSON and oversized bodies; permits large show manifests', async () => {
  const handler = endpoint('photos', { POST: async ({ body }) => body() })
  const get = await handler.fetch(new Request('https://example.com/api/photos'))
  assert.equal(get.status, 405)
  assert.equal(get.headers.get('allow'), 'POST')
  const post = (body: string) => new Request('https://example.com/api/photos', { method: 'POST', headers: { 'content-type': 'application/json' }, body })
  for (const body of ['[]', '{bad', '{}'.repeat(10_000)]) assert.equal((await handler.fetch(post(body))).status, 400)
  assert.equal((await handler.fetch(post('{"action":"test"}'))).status, 200)
  const show = endpoint('show', { POST: async ({ body }) => body() })
  const manifest = JSON.stringify({ cached: Array.from({ length: 2000 }, () => ({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', expiresAt: '2026-10-03T12:00:00.000Z' })) })
  assert.equal((await show.fetch(post(manifest))).status, 200)
  assert.equal((await show.fetch(post(JSON.stringify({ payload: 'a'.repeat(300_000) })))).status, 400)
})
