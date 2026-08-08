export class ApiError extends Error {
  readonly code: string
  readonly status: number

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

type ApiRequestOptions = Readonly<{
  body?: unknown
  method?: 'GET' | 'POST'
  token?: string
}>

function readError(payload: unknown): Readonly<{ code: string; message: string }> | null {
  if (typeof payload !== 'object' || payload === null || !('error' in payload)) return null
  const error = payload.error
  if (typeof error !== 'object' || error === null) return null
  if (!('code' in error) || !('message' in error)) return null
  return typeof error.code === 'string' && typeof error.message === 'string'
    ? { code: error.code, message: error.message }
    : null
}

export async function apiRequest<T>(
  path: string,
  { body, method = 'GET', token }: ApiRequestOptions,
): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' })

  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (body !== undefined) headers.set('Content-Type', 'application/json')

  const response = await fetch(path, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers,
    method,
    signal: AbortSignal.timeout(12_000),
  })

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ApiError(response.status, 'invalid_response', 'The server returned an invalid response.')
  }

  if (!response.ok) {
    const error = readError(payload)
    throw new ApiError(
      response.status,
      error?.code ?? 'request_failed',
      error?.message ?? 'The request failed. Try again.',
    )
  }

  return payload as T
}
