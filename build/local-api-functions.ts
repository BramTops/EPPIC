import type { IncomingMessage } from 'node:http'

import type { Plugin } from 'vite'

import events from '../api/events.ts'
import join from '../api/join.ts'
import photos from '../api/photos.ts'
import show from '../api/show.ts'
import uploads from '../api/uploads.ts'
import type { VercelFetchHandler } from '../server/http.ts'

const handlers: Readonly<Record<string, VercelFetchHandler>> = {
  '/api/events': events,
  '/api/join': join,
  '/api/photos': photos,
  '/api/show': show,
  '/api/uploads': uploads,
}

function requestHeaders(request: IncomingMessage): Headers {
  const headers = new Headers()

  for (const [name, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item)
    } else if (value !== undefined) {
      headers.set(name, value)
    }
  }

  return headers
}

async function requestBody(request: IncomingMessage): Promise<ArrayBuffer | undefined> {
  if (request.method === 'GET' || request.method === 'HEAD') return undefined

  const chunks: Uint8Array[] = []
  for await (const chunk of request) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }

  if (chunks.length === 0) return undefined

  const body = Buffer.concat(chunks)
  return body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer
}

export function localApiFunctions(): Plugin {
  return {
    name: 'eppic-local-api-functions',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const requestUrl = new URL(request.url ?? '/', 'http://eppic.local')
        const handler = handlers[requestUrl.pathname]

        if (!handler) {
          if (requestUrl.pathname.startsWith('/api/')) {
            response.statusCode = 404
            response.setHeader('cache-control', 'no-store')
            response.setHeader('content-type', 'application/json; charset=utf-8')
            response.setHeader('x-content-type-options', 'nosniff')
            response.end(
              JSON.stringify({
                error: { code: 'not_found', message: 'API Function not found.' },
              }),
            )
            return
          }

          next()
          return
        }

        try {
          const body = await requestBody(request)
          const functionResponse = await handler.fetch(
            new Request(`http://eppic.local${requestUrl.pathname}${requestUrl.search}`, {
              body,
              headers: requestHeaders(request),
              method: request.method,
            }),
          )

          response.statusCode = functionResponse.status
          functionResponse.headers.forEach((value, name) => response.setHeader(name, value))

          if (request.method === 'HEAD') {
            response.end()
            return
          }

          response.end(Buffer.from(await functionResponse.arrayBuffer()))
        } catch (error) {
          next(error as Error)
        }
      })
    },
  }
}
