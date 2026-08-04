import { createServer } from 'vite'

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

  for (const endpoint of ['events', 'photos', 'join', 'uploads', 'show']) {
    const response = await fetch(`${origin}/api/${endpoint}`)
    const body = (await response.json()) as Record<string, unknown>

    if (response.status !== 200 || body.endpoint !== endpoint || body.ok !== true) {
      throw new Error(`Local development adapter failed for /api/${endpoint}`)
    }
  }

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

console.log('Local dev server preserves Functions and serves every required SPA deep link.')
