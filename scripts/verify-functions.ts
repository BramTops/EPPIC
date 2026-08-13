import events from '../api/events.js'
import join from '../api/join.js'
import photos from '../api/photos.js'
import show from '../api/show.js'
import uploads from '../api/uploads.js'
import type { VercelFetchHandler } from '../server/http.js'

const handlers = { events, join, photos, show, uploads } as const

type Method = 'DELETE' | 'GET' | 'POST'

async function expectError(
  endpoint: string,
  handler: VercelFetchHandler,
  method: Method,
  status: number,
  code: string,
  allow?: string,
): Promise<void> {
  const response = await handler.fetch(
    new Request(`http://localhost/api/${endpoint}`, { method }),
  )
  const body = (await response.json()) as { error?: { code?: unknown } }

  if (response.status !== status || body.error?.code !== code) {
    throw new Error(`${method} /api/${endpoint} did not return ${status} ${code}`)
  }
  if (allow !== undefined && response.headers.get('allow') !== allow) {
    throw new Error(`${method} /api/${endpoint} returned the wrong Allow header`)
  }
  if (response.headers.get('cache-control') !== 'no-store') {
    throw new Error(`${method} /api/${endpoint} response can be cached`)
  }
}

async function expectJsonError(
  endpoint: string,
  handler: VercelFetchHandler,
  body: Record<string, unknown>,
  status: number,
  code: string,
): Promise<void> {
  const response = await handler.fetch(
    new Request(`http://localhost/api/${endpoint}`, {
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    }),
  )
  const responseBody = (await response.json()) as { error?: { code?: unknown } }

  if (response.status !== status || responseBody.error?.code !== code) {
    throw new Error(`POST /api/${endpoint} did not return ${status} ${code}`)
  }
  if (response.headers.get('cache-control') !== 'no-store') {
    throw new Error(`POST /api/${endpoint} response can be cached`)
  }
}

await expectError('events', handlers.events, 'GET', 401, 'unauthorized')
await expectError('events', handlers.events, 'POST', 401, 'unauthorized')
await expectError('events', handlers.events, 'DELETE', 405, 'method_not_allowed', 'GET, POST')

await expectError('photos', handlers.photos, 'GET', 401, 'unauthorized')
await expectError('photos', handlers.photos, 'POST', 401, 'unauthorized')

await expectError('join', handlers.join, 'GET', 405, 'method_not_allowed', 'POST')
await expectError('join', handlers.join, 'POST', 400, 'invalid_request')

await expectError('uploads', handlers.uploads, 'GET', 405, 'method_not_allowed', 'POST')
await expectError('uploads', handlers.uploads, 'POST', 400, 'invalid_request')

await expectError('show', handlers.show, 'GET', 405, 'method_not_allowed', 'POST')
await expectError('show', handlers.show, 'POST', 400, 'invalid_request')

await expectJsonError(
  'join',
  handlers.join,
  { action: 'resolve', token: 'not-a-capability-token' },
  400,
  'invalid_request',
)
await expectJsonError(
  'uploads',
  handlers.uploads,
  { action: 'reserve', token: 'not-a-capability-token' },
  400,
  'invalid_request',
)
await expectJsonError(
  'show',
  handlers.show,
  { action: 'snapshot', cachedReads: [], token: 'not-a-capability-token' },
  400,
  'invalid_request',
)

console.log('All explicit API Function handlers returned their expected safe responses.')
