import { randomUUID } from 'node:crypto'

import type { ApiErrorBody, ApiErrorCode } from '../shared/types.js'
import { env } from './env.js'

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly detail?: ApiErrorBody['error']['detail'],
  ) {
    super(message)
  }
}

export const notFound = (what = 'Not found.') => new HttpError(404, 'not_found', what)
export const invalid = (message: string) => new HttpError(400, 'invalid_request', message)

export type Context = Readonly<{
  request: Request
  url: URL
  body: () => Promise<Record<string, unknown>>
}>

type Method = 'GET' | 'POST'
type RouteHandler = (context: Context) => Promise<unknown>
export type Endpoint = Readonly<{ fetch(request: Request): Promise<Response> }>

const MAX_BODY_BYTES = 16_384
const SAFE_CATEGORY = /^[A-Za-z0-9._:-]{1,64}$/

export function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  const response = new Response(JSON.stringify(body), { status, headers })
  response.headers.set('cache-control', 'no-store')
  response.headers.set('content-type', 'application/json; charset=utf-8')
  response.headers.set('x-content-type-options', 'nosniff')
  return response
}

function errorBody(error: HttpError): ApiErrorBody {
  return { error: { code: error.code, message: error.message, ...(error.detail ? { detail: error.detail } : {}) } }
}

async function readBody(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw invalid('Content-Type must be application/json.')
  }
  const reader = request.body?.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBytes) {
        await reader.cancel()
        throw invalid('A small JSON body is required.')
      }
      chunks.push(value)
    }
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (!bytes) throw invalid('A small JSON body is required.')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw invalid('Request body contains invalid JSON.')
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw invalid('JSON body must be an object.')
  return body as Record<string, unknown>
}

/**
 * Logs only a request ID, the fixed operation name and a provider error code.
 * Messages, bodies, tokens, emails, URLs and Storage paths never reach logs or
 * Sentry because provider messages can echo any of them.
 */
export function formatFailure(requestId: string, operation: string, error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null
  return JSON.stringify({
    outcome: 'error',
    operation,
    requestId,
    category: typeof code === 'string' && SAFE_CATEGORY.test(code) ? code : 'unexpected',
  })
}

let sentry: Promise<typeof import('@sentry/node')> | undefined

// Sentry is loaded only when an error occurs and a DSN is configured, so it
// costs nothing on the hot path or in environments without Sentry.
async function report(line: string): Promise<void> {
  const dsn = env().sentryDsn
  if (!dsn) return
  sentry ??= import('@sentry/node').then((module) => {
    module.init({
      dsn,
      defaultIntegrations: false,
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
      tracesSampleRate: 0,
    })
    return module
  })
  const module = await sentry
  const fields = JSON.parse(line) as Record<string, string>
  module.captureException(new Error(`${fields.operation} failed: ${fields.category}`), { tags: fields })
  await module.flush(2_000)
}

export async function logFailure(requestId: string, operation: string, error: unknown): Promise<void> {
  const line = formatFailure(requestId, operation, error)
  console.error(line)
  await report(line).catch(() => undefined)
}

export function endpoint(name: string, handlers: Partial<Record<Method, RouteHandler>>): Endpoint {
  const allowed = Object.keys(handlers).join(', ')

  return {
    async fetch(request) {
      const handler = handlers[request.method as Method]
      if (!handler) {
        return json(
          { error: { code: 'method_not_allowed', message: 'Method not allowed.' } },
          405,
          { allow: allowed },
        )
      }

      try {
        // CORS is not authorization, but cross-site browser calls have no business here.
        const origin = request.headers.get('origin')
        if (origin && origin !== env().appOrigin) throw new HttpError(403, 'forbidden', 'Origin not allowed.')

        const url = new URL(request.url)
        let body: Promise<Record<string, unknown>> | undefined
        // Show cache manifests contain up to 2,000 UUIDs and expiry timestamps.
        const maxBytes = name === 'show' ? 256 * 1024 : MAX_BODY_BYTES
        const result = await handler({ request, url, body: () => (body ??= readBody(request, maxBytes)) })
        return result instanceof Response ? result : json(result ?? { ok: true })
      } catch (error) {
        if (error instanceof HttpError) return json(errorBody(error), error.status)
        await logFailure(randomUUID(), `${request.method} /api/${name}`, error)
        return json({ error: { code: 'internal_error', message: 'Something went wrong. Try again.' } }, 500)
      }
    },
  }
}
