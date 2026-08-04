import { serverConfig } from './config.js'

export type FoundationEndpoint = 'events' | 'join' | 'photos' | 'show' | 'uploads'

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers)
  headers.set('cache-control', 'no-store')
  headers.set('content-type', 'application/json; charset=utf-8')
  headers.set('x-content-type-options', 'nosniff')

  return new Response(JSON.stringify(body), { ...init, headers })
}

export function foundationResponse(endpoint: FoundationEndpoint): Response {
  return jsonResponse({
    api: serverConfig.apiVersion,
    endpoint,
    ok: true,
  })
}

export function methodNotAllowedResponse(allowed: readonly string[]): Response {
  return jsonResponse(
    {
      error: {
        code: 'method_not_allowed',
        message: 'This M1 endpoint only exposes a safe smoke response.',
      },
    },
    {
      status: 405,
      headers: { allow: allowed.join(', ') },
    },
  )
}
