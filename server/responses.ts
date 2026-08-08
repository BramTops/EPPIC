import { serverConfig } from './config.js'

export type FoundationEndpoint = 'events' | 'join' | 'photos' | 'show' | 'uploads'

export function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers)
  headers.set('cache-control', 'no-store')
  headers.set('content-type', 'application/json; charset=utf-8')
  headers.set('x-content-type-options', 'nosniff')

  return new Response(JSON.stringify(body), { ...init, headers })
}

export type ApiErrorCode =
  | 'conflict'
  | 'event_not_live'
  | 'internal_error'
  | 'invalid_photo'
  | 'invalid_request'
  | 'method_not_allowed'
  | 'not_found'
  | 'unauthorized'
  | 'upload_failed'

export function errorResponse(
  status: number,
  code: ApiErrorCode,
  message: string,
  init: ResponseInit = {},
): Response {
  return jsonResponse({ error: { code, message } }, { ...init, status })
}

export function foundationResponse(endpoint: FoundationEndpoint): Response {
  return jsonResponse({
    api: serverConfig.apiVersion,
    endpoint,
    ok: true,
  })
}

export function methodNotAllowedResponse(allowed: readonly string[]): Response {
  return errorResponse(
    405,
    'method_not_allowed',
    'This method is not supported for the requested endpoint.',
    { headers: { allow: allowed.join(', ') } },
  )
}
