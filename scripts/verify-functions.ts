import events from '../api/events.js'
import join from '../api/join.js'
import photos from '../api/photos.js'
import show from '../api/show.js'
import uploads from '../api/uploads.js'

const handlers = { events, join, photos, show, uploads } as const

for (const [endpoint, handler] of Object.entries(handlers)) {
  const getResponse = await handler.fetch(new Request(`http://localhost/api/${endpoint}`))
  const getBody = (await getResponse.json()) as Record<string, unknown>

  if (endpoint === 'events') {
    const error = getBody.error as Record<string, unknown> | undefined
    if (getResponse.status !== 401 || error?.code !== 'unauthorized') {
      throw new Error('events did not reject an unauthenticated M2 host request')
    }
  } else if (getResponse.status !== 200 || getBody.ok !== true || getBody.endpoint !== endpoint) {
    throw new Error(`${endpoint} did not return the expected safe foundation response`)
  }

  if (getResponse.headers.get('cache-control') !== 'no-store') {
    throw new Error(`${endpoint} response can be cached`)
  }

  const postResponse = await handler.fetch(
    new Request(`http://localhost/api/${endpoint}`, { method: 'POST' }),
  )

  if (endpoint === 'events') {
    const postBody = (await postResponse.json()) as {
      error?: { code?: unknown }
    }
    if (postResponse.status !== 401 || postBody.error?.code !== 'unauthorized') {
      throw new Error('events did not authenticate a supported POST request')
    }

    const deleteResponse = await handler.fetch(
      new Request('http://localhost/api/events', { method: 'DELETE' }),
    )
    if (deleteResponse.status !== 405 || deleteResponse.headers.get('allow') !== 'GET, POST') {
      throw new Error('events did not reject an unsupported method safely')
    }
  } else if (postResponse.status !== 405 || postResponse.headers.get('allow') !== 'GET, HEAD') {
    throw new Error(`${endpoint} did not reject unimplemented methods safely`)
  }
}

console.log('All explicit API Function handlers returned their expected M2-safe responses.')
