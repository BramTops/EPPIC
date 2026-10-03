import { existsSync } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import path from 'node:path'

import type { Plugin } from 'vite'

import type { Endpoint } from '../server/http.js'

async function readBody(request: IncomingMessage): Promise<Blob | undefined> {
  if (request.method === 'GET' || request.method === 'HEAD') return undefined
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(Buffer.from(chunk))
  return chunks.length > 0 ? new Blob([Buffer.concat(chunks)]) : undefined
}

function toHeaders(request: IncomingMessage): Headers {
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    for (const item of [value ?? []].flat()) headers.append(name, item)
  }
  return headers
}

/**
 * Serves `api/<name>.ts` through Vite's module graph during `npm run dev`, so
 * the exact handlers deployed to Vercel run locally and reload on change.
 */
export function localApiFunctions(): Plugin {
  return {
    name: 'eppic-local-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url ?? '/', 'http://localhost')
        if (!url.pathname.startsWith('/api/')) return next()

        const name = /^\/api\/([a-z-]+)$/.exec(url.pathname)?.[1]
        const file = name ? path.join(server.config.root, 'api', `${name}.ts`) : null
        if (!file || !existsSync(file)) {
          response.statusCode = 404
          response.setHeader('content-type', 'application/json; charset=utf-8')
          response.end(JSON.stringify({ error: { code: 'not_found', message: 'API route not found.' } }))
          return
        }

        try {
          const handler = (await server.ssrLoadModule(file)).default as Endpoint
          const result = await handler.fetch(
            new Request(`http://${request.headers.host ?? 'localhost'}${request.url}`, {
              method: request.method,
              headers: toHeaders(request),
              body: await readBody(request),
            }),
          )
          response.statusCode = result.status
          result.headers.forEach((value, header) => response.setHeader(header, value))
          if (result.body) for await (const chunk of result.body) response.write(chunk)
          response.end()
        } catch (error) {
          next(error as Error)
        }
      })
    },
  }
}
