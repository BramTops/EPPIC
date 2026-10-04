import assert from 'node:assert/strict'
import test from 'node:test'

import accountEndpoint from '../api/account.js'
import { sendHostInvitation, type HostInvitation } from '../server/email.js'
import { env } from '../server/env.js'
import { HttpError } from '../server/http.js'

// Fake credentials only; every outbound request is intercepted.
process.env.SUPABASE_URL = 'https://email-test.invalid'
process.env.SUPABASE_SECRET_KEY = 'sb_secret_email_test'
process.env.VITE_APP_ORIGIN = 'https://app-test.invalid'
process.env.RESEND_API_KEY = 're_email_test_fake'
process.env.RESEND_FROM_EMAIL = 'sender@example.invalid'
delete process.env.SENTRY_DSN

const invitation: HostInvitation = {
  email: 'guest@example.invalid', created_at: '2026-10-03T12:00:00.000Z', accepted_at: null, revoked_at: null,
}
const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
})

test('email configuration is optional for unrelated server endpoints', () => {
  const config = env({ SUPABASE_URL: 'https://test.invalid', SUPABASE_SECRET_KEY: 'fake', VITE_APP_ORIGIN: 'https://app.invalid' })
  assert.equal(config.resendApiKey, null)
  assert.equal(config.resendFromEmail, null)
})

test('invitation email uses the configured sender, bilingual text and a stable hashed retry key', async (context) => {
  const requests: Request[] = []
  context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(new Request(input, init))
    return jsonResponse({ id: 'fake-email-id' })
  })
  await sendHostInvitation(invitation)
  await sendHostInvitation(invitation)
  await sendHostInvitation({ ...invitation, created_at: '2026-10-04T12:00:00.000Z' })
  const first = requests[0]!
  assert.equal(first.url, 'https://api.resend.com/emails')
  assert.equal(first.method, 'POST')
  assert.equal(first.headers.get('authorization'), 'Bearer re_email_test_fake')
  const key = first.headers.get('Idempotency-Key')!
  assert.match(key, /^host-invitation-[a-f0-9]{64}$/)
  assert.equal(requests[1]!.headers.get('Idempotency-Key'), key)
  assert.notEqual(requests[2]!.headers.get('Idempotency-Key'), key)
  const body = await first.json() as { from: string; to: string[]; text: string }
  assert.equal(body.from, 'EPPIC <sender@example.invalid>')
  assert.deepEqual(body.to, [invitation.email])
  assert.match(body.text, /Je bent uitgenodigd/)
  assert.match(body.text, /You are invited/)
  assert.match(body.text, /https:\/\/app-test.invalid\/host\/sign-in/)
  assert.ok(!JSON.stringify(body).includes(process.env.RESEND_API_KEY!))
})

test('provider failure gives a safe retry error without reflecting provider secrets', async (context) => {
  let calls = 0
  const keys: (string | null)[] = []
  context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    keys.push(new Request(input, init).headers.get('Idempotency-Key'))
    return ++calls === 1 ? jsonResponse({ message: 're_email_test_fake guest@example.invalid' }, 503) : jsonResponse({ id: 'ok' })
  })
  await assert.rejects(sendHostInvitation(invitation), (error: unknown) => {
    assert.ok(error instanceof HttpError)
    assert.equal(error.status, 502)
    assert.match(error.message, /Access was granted/)
    assert.match(error.message, /Retry/)
    assert.ok(!error.message.includes('re_email_test_fake'))
    assert.ok(!error.message.includes(invitation.email))
    return true
  })
  await sendHostInvitation(invitation)
  assert.equal(keys[0], keys[1])
})

test('network errors are sanitized and accepted or revoked invitations send nothing', async (context) => {
  let calls = 0
  context.mock.method(globalThis, 'fetch', async () => {
    calls += 1
    throw new Error('re_email_test_fake secret provider diagnostics')
  })
  await assert.rejects(sendHostInvitation({ ...invitation, accepted_at: invitation.created_at }), (error: unknown) => error instanceof HttpError && error.status === 409)
  await assert.rejects(sendHostInvitation({ ...invitation, revoked_at: invitation.created_at }), (error: unknown) => error instanceof HttpError && error.status === 409)
  assert.equal(calls, 0)
  await assert.rejects(sendHostInvitation(invitation), (error: unknown) => error instanceof HttpError && error.status === 502 && !error.message.includes('secret'))
})

test('invitation endpoint rejects unauthenticated requests before writing or sending', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => { throw new Error('No provider request expected') })
  const response = await accountEndpoint.fetch(new Request('https://app-test.invalid/api/account', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'invite', email: invitation.email }),
  }))
  assert.equal(response.status, 401)
})

test('authenticated invitations persist access before email and retry failed delivery', async (context) => {
  const hostId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  const token = [
    { alg: 'HS256', typ: 'JWT' },
    { sub: hostId, email: 'host@example.invalid', exp: Math.floor(Date.now() / 1000) + 3600 },
  ].map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.') + '.ZmFrZQ'
  let row = { ...invitation, invited_by: hostId }
  let eligible = 'eligible'
  let failDelivery = true
  const operations: string[] = []
  const emailKeys: (string | null)[] = []
  context.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    operations.push(`${request.method} ${url.pathname}`)
    if (url.pathname === '/auth/v1/user') return jsonResponse({ id: hostId, email: 'host@example.invalid' })
    if (url.pathname === '/rest/v1/profiles') return jsonResponse([{ email: 'host@example.invalid' }])
    if (url.pathname === '/rest/v1/rpc/touch_profile') return jsonResponse([{ suspended: false, deleted: false }])
    if (url.pathname === '/rest/v1/rpc/sign_in_eligibility') return jsonResponse(eligible)
    if (url.pathname === '/rest/v1/host_invitations') {
      if (request.method === 'POST') {
        assert.equal(request.headers.get('prefer'), 'resolution=ignore-duplicates')
        assert.deepEqual(await request.json(), { email: invitation.email, invited_by: hostId })
        return new Response(null, { status: 201 })
      }
      return jsonResponse(row)
    }
    if (url.origin === 'https://api.resend.com') {
      emailKeys.push(request.headers.get('Idempotency-Key'))
      return jsonResponse(failDelivery ? { message: 'fake secret provider body' } : { id: 'queued' }, failDelivery ? 503 : 200)
    }
    throw new Error(`Unexpected intercepted request: ${url.pathname}`)
  })
  const invite = () => accountEndpoint.fetch(new Request('https://app-test.invalid/api/account', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ action: 'invite', email: 'Guest@Example.Invalid' }),
  }))
  assert.equal((await invite()).status, 502)
  assert.ok(operations.indexOf('POST /rest/v1/host_invitations') < operations.indexOf('POST /emails'))
  failDelivery = false
  assert.equal((await invite()).status, 200)
  assert.equal(emailKeys[0], emailKeys[1])

  row = { ...row, revoked_at: invitation.created_at }
  assert.equal((await invite()).status, 409)
  row = { ...row, revoked_at: null, accepted_at: invitation.created_at }
  assert.equal((await invite()).status, 409)
  row = { ...row, accepted_at: null, invited_by: 'another-host' }
  assert.equal((await invite()).status, 409)
  row = { ...row, invited_by: hostId }
  eligible = 'suspended'
  assert.equal((await invite()).status, 409)
  assert.equal(emailKeys.length, 2)
})
