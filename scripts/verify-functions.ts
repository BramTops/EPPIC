import events from '../api/events.js'
import join from '../api/join.js'
import photos from '../api/photos.js'
import show from '../api/show.js'
import uploads from '../api/uploads.js'

const handlers = { events, join, photos, show, uploads } as const

for (const [endpoint, handler] of Object.entries(handlers)) {
  const getResponse = await handler.fetch(new Request(`http://localhost/api/${endpoint}`))
  const getBody = (await getResponse.json()) as Record<string, unknown>

  if (getResponse.status !== 200 || getBody.ok !== true || getBody.endpoint !== endpoint) {
    throw new Error(`${endpoint} did not return the expected safe M1 response`)
  }

  if (getResponse.headers.get('cache-control') !== 'no-store') {
    throw new Error(`${endpoint} response can be cached`)
  }

  const postResponse = await handler.fetch(
    new Request(`http://localhost/api/${endpoint}`, { method: 'POST' }),
  )

  if (postResponse.status !== 405 || postResponse.headers.get('allow') !== 'GET, HEAD') {
    throw new Error(`${endpoint} did not reject unimplemented methods safely`)
  }
}

console.log('All explicit API Function handlers returned safe M1 responses.')
