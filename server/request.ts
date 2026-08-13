const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const CAPABILITY_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/
const SAFE_CATEGORY_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/
const SAFE_OPERATION_PATTERN = /^(GET|POST|DELETE) \/api\/(events|photos|join|uploads|show)( storage deletion)?$/
const MAX_BODY_BYTES = 8_192

export type ValidationResult<T> = Readonly<{ value: T }> | Readonly<{ message: string }>

export function validValue<T>(value: T): ValidationResult<T> {
  return { value }
}

export function invalidValue(message: string): ValidationResult<never> {
  return { message }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateUuid(value: unknown, label: string): ValidationResult<string> {
  return typeof value === 'string' && UUID_PATTERN.test(value)
    ? validValue(value)
    : invalidValue(`A valid ${label} is required.`)
}

export function validateCapabilityToken(value: unknown): ValidationResult<string> {
  return typeof value === 'string' && CAPABILITY_TOKEN_PATTERN.test(value)
    ? validValue(value)
    : invalidValue('A valid event link is required.')
}

export async function readJsonBody(
  request: Request,
): Promise<ValidationResult<Record<string, unknown>>> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return invalidValue('Content-Type must be application/json.')
  }

  const declaredLength = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return invalidValue('Request body is too large.')
  }

  try {
    const text = await request.text()
    if (text.length === 0 || text.length > MAX_BODY_BYTES) {
      return invalidValue('A small JSON request body is required.')
    }

    const body: unknown = JSON.parse(text)
    return isRecord(body) ? validValue(body) : invalidValue('JSON body must be an object.')
  } catch {
    return invalidValue('Request body contains invalid JSON.')
  }
}

export function checkOrigin(request: Request, appOrigin: string): boolean {
  const origin = request.headers.get('origin')
  return !origin || origin === appOrigin
}

function errorCategory(error: unknown): string {
  if (!isRecord(error) || typeof error.code !== 'string') return 'unexpected'
  return SAFE_CATEGORY_PATTERN.test(error.code) ? error.code : 'unexpected'
}

export function formatFailureLog(requestId: string, operation: string, error: unknown): string {
  return JSON.stringify({
    category: errorCategory(error),
    operation: SAFE_OPERATION_PATTERN.test(operation) ? operation : 'unknown',
    outcome: 'error',
    requestId: UUID_PATTERN.test(requestId) ? requestId : 'unknown',
  })
}

export function logFailure(requestId: string, operation: string, error: unknown): void {
  console.error(formatFailureLog(requestId, operation, error))
}
