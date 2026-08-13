import { createServer } from 'vite'

type Method = 'GET' | 'POST'

async function expectApiError(
  origin: string,
  endpoint: string,
  method: Method,
  status: number,
  code: string,
  allow?: string,
): Promise<void> {
  const response = await fetch(`${origin}/api/${endpoint}`, { method })
  const body = (await response.json()) as { error?: { code?: unknown } }

  if (response.status !== status || body.error?.code !== code) {
    throw new Error(`Local ${method} /api/${endpoint} did not return ${status} ${code}`)
  }
  if (allow !== undefined && response.headers.get('allow') !== allow) {
    throw new Error(`Local ${method} /api/${endpoint} returned the wrong Allow header`)
  }
  if (response.headers.get('cache-control') !== 'no-store') {
    throw new Error(`Local ${method} /api/${endpoint} response can be cached`)
  }
}

const server = await createServer({
  logLevel: 'silent',
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
})

try {
  await server.listen()
  const address = server.httpServer?.address()

  if (!address || typeof address === 'string') {
    throw new Error('Could not determine Vite development server address')
  }

  const origin = `http://127.0.0.1:${address.port}`

  await expectApiError(origin, 'events', 'GET', 401, 'unauthorized')
  await expectApiError(origin, 'events', 'POST', 401, 'unauthorized')
  await expectApiError(origin, 'photos', 'GET', 401, 'unauthorized')
  await expectApiError(origin, 'photos', 'POST', 401, 'unauthorized')
  await expectApiError(origin, 'join', 'GET', 405, 'method_not_allowed', 'POST')
  await expectApiError(origin, 'join', 'POST', 400, 'invalid_request')
  await expectApiError(origin, 'uploads', 'GET', 405, 'method_not_allowed', 'POST')
  await expectApiError(origin, 'uploads', 'POST', 400, 'invalid_request')
  await expectApiError(origin, 'show', 'GET', 405, 'method_not_allowed', 'POST')
  await expectApiError(origin, 'show', 'POST', 400, 'invalid_request')

  for (const route of ['/join', '/show', '/host/events', '/auth/callback']) {
    const response = await fetch(`${origin}${route}`)
    const body = await response.text()

    if (response.status !== 200 || !body.includes('<div id="root"></div>')) {
      throw new Error(`Local development SPA fallback failed for ${route}`)
    }
  }

  const unknownApiResponse = await fetch(`${origin}/api/not-a-function`)
  if (
    unknownApiResponse.status !== 404 ||
    !unknownApiResponse.headers.get('content-type')?.includes('application/json')
  ) {
    throw new Error('Unknown /api/* path was captured by the local SPA fallback')
  }
} finally {
  await server.close()
}

console.log('Local dev server preserves M4 Functions and every required SPA deep link.')
