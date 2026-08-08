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

await expectError('events', handlers.events, 'GET', 401, 'unauthorized')
await expectError('events', handlers.events, 'POST', 401, 'unauthorized')
await expectError('events', handlers.events, 'DELETE', 405, 'method_not_allowed', 'GET, POST')

await expectError('photos', handlers.photos, 'GET', 401, 'unauthorized')
await expectError('photos', handlers.photos, 'POST', 405, 'method_not_allowed', 'GET')

await expectError('join', handlers.join, 'GET', 405, 'method_not_allowed', 'POST')
await expectError('join', handlers.join, 'POST', 400, 'invalid_request')

await expectError('uploads', handlers.uploads, 'GET', 405, 'method_not_allowed', 'POST')
await expectError('uploads', handlers.uploads, 'POST', 400, 'invalid_request')

const showResponse = await handlers.show.fetch(new Request('http://localhost/api/show'))
const showBody = (await showResponse.json()) as Record<string, unknown>
if (showResponse.status !== 200 || showBody.ok !== true || showBody.endpoint !== 'show') {
  throw new Error('GET /api/show did not preserve the safe M4 placeholder')
}
if (showResponse.headers.get('cache-control') !== 'no-store') {
  throw new Error('GET /api/show response can be cached')
}
await expectError('show', handlers.show, 'POST', 405, 'method_not_allowed', 'GET, HEAD')

console.log('All explicit API Function handlers returned their expected M3-safe responses.')
