import { preview } from 'vite'

const server = await preview({
  logLevel: 'silent',
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: false,
  },
})

try {
  const address = server.httpServer.address()

  if (!address || typeof address === 'string') {
    throw new Error('Could not determine Vite preview address')
  }

  const origin = `http://127.0.0.1:${address.port}`

  for (const route of ['/join', '/show', '/host/events', '/auth/callback']) {
    const response = await fetch(`${origin}${route}`)
    const body = await response.text()

    if (response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) {
      throw new Error(`Production preview did not serve SPA HTML for ${route}`)
    }

    if (!body.includes('<div id="root"></div>')) {
      throw new Error(`Production preview returned unexpected HTML for ${route}`)
    }
  }
} finally {
  await server.close()
}

console.log('Production SPA output serves all required deep-link placeholders.')
