import { randomUUID } from 'node:crypto'

import { authenticateHost } from './authorization.js'
import { getServerEnvironment } from './env.js'
import {
  createOwnedEvent,
  getOwnedEvent,
  listOwnedEvents,
  transitionOwnedEvent,
  updateOwnedEvent,
  type EventFields,
  type ModerationMode,
} from './events.js'
import type { VercelFetchHandler } from './http.js'
import {
  errorResponse,
  jsonResponse,
  methodNotAllowedResponse,
} from './responses.js'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MAX_BODY_BYTES = 8_192

type ValidationResult<T> = Readonly<{ value: T }> | Readonly<{ message: string }>
type MutableEventFields = {
  -readonly [Key in keyof EventFields]: EventFields[Key]
}

function validValue<T>(value: T): ValidationResult<T> {
  return { value }
}

function invalidValue(message: string): ValidationResult<never> {
  return { message }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validateId(value: unknown): ValidationResult<string> {
  return typeof value === 'string' && UUID_PATTERN.test(value)
    ? validValue(value)
    : invalidValue('A valid event id is required.')
}

function validateInternalName(value: unknown): ValidationResult<string> {
  if (typeof value !== 'string') return invalidValue('Internal name is required.')
  const normalized = value.trim()
  return normalized.length >= 1 && normalized.length <= 40
    ? validValue(normalized)
    : invalidValue('Internal name must contain 1 to 40 characters.')
}

function validatePublicTitle(value: unknown): ValidationResult<string | null> {
  if (value === null || value === undefined || value === '') return validValue(null)
  if (typeof value !== 'string') return invalidValue('Public title must be text.')
  const normalized = value.trim()
  return normalized.length >= 1 && normalized.length <= 40
    ? validValue(normalized)
    : invalidValue('Public title must contain at most 40 characters.')
}

function validateModerationMode(value: unknown): ValidationResult<ModerationMode> {
  return value === 'automatic' || value === 'manual'
    ? validValue(value)
    : invalidValue('Moderation mode must be automatic or manual.')
}

function valueOf<T>(result: ValidationResult<T>): T | undefined {
  return 'value' in result ? result.value : undefined
}

function firstValidationMessage(...results: readonly ValidationResult<unknown>[]): string | null {
  for (const result of results) {
    if ('message' in result) return result.message
  }
  return null
}

function parseCreateFields(body: Record<string, unknown>): ValidationResult<EventFields> {
  const internalName = validateInternalName(body.internalName)
  const publicTitle = validatePublicTitle(body.publicTitle)
  const moderationMode = validateModerationMode(body.moderationMode)
  const message = firstValidationMessage(internalName, publicTitle, moderationMode)
  if (message) return invalidValue(message)

  return validValue({
    internalName: valueOf(internalName) as string,
    moderationMode: valueOf(moderationMode) as ModerationMode,
    publicTitle: valueOf(publicTitle) as string | null,
  })
}

function parseUpdateFields(body: Record<string, unknown>): ValidationResult<Partial<EventFields>> {
  const fields: Partial<MutableEventFields> = {}
  const results: ValidationResult<unknown>[] = []

  if ('internalName' in body) {
    const result = validateInternalName(body.internalName)
    results.push(result)
    if ('value' in result) fields.internalName = result.value
  }
  if ('publicTitle' in body) {
    const result = validatePublicTitle(body.publicTitle)
    results.push(result)
    if ('value' in result) fields.publicTitle = result.value
  }
  if ('moderationMode' in body) {
    const result = validateModerationMode(body.moderationMode)
    results.push(result)
    if ('value' in result) fields.moderationMode = result.value
  }

  const message = firstValidationMessage(...results)
  if (message) return invalidValue(message)
  return Object.keys(fields).length > 0
    ? validValue(fields)
    : invalidValue('At least one event field is required.')
}

async function readJsonBody(request: Request): Promise<ValidationResult<Record<string, unknown>>> {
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

function checkOrigin(request: Request, appOrigin: string): Response | null {
  const origin = request.headers.get('origin')
  return origin && origin !== appOrigin
    ? errorResponse(403, 'unauthorized', 'Request origin is not allowed.')
    : null
}

function mutationError(outcome: 'conflict' | 'not_found'): Response {
  return outcome === 'not_found'
    ? errorResponse(404, 'not_found', 'Event not found.')
    : errorResponse(409, 'conflict', 'Event state changed. Refresh and try again.')
}

function invalidRequest(message: string): Response {
  return errorResponse(400, 'invalid_request', message)
}

function logFailure(requestId: string, operation: string, error: unknown): void {
  const category = isRecord(error) && typeof error.code === 'string' ? error.code : 'unexpected'
  console.error(JSON.stringify({ category, operation, outcome: 'error', requestId }))
}

async function handleGet(request: Request, ownerId: string, appOrigin: string): Promise<Response> {
  const rawId = new URL(request.url).searchParams.get('id')
  if (!rawId) return jsonResponse({ data: { events: await listOwnedEvents(ownerId) } })

  const id = validateId(rawId)
  if ('message' in id) return invalidRequest(id.message)

  const event = await getOwnedEvent(ownerId, id.value, appOrigin)
  return event
    ? jsonResponse({ data: { event } })
    : errorResponse(404, 'not_found', 'Event not found.')
}

async function handlePost(request: Request, ownerId: string, appOrigin: string): Promise<Response> {
  const parsedBody = await readJsonBody(request)
  if ('message' in parsedBody) return invalidRequest(parsedBody.message)

  const { value: body } = parsedBody
  const action = body.action

  if (action === 'create') {
    const fields = parseCreateFields(body)
    if ('message' in fields) return invalidRequest(fields.message)
    const event = await createOwnedEvent(ownerId, fields.value, appOrigin)
    return jsonResponse({ data: { event } }, { status: 201 })
  }

  const id = validateId(body.id)
  if ('message' in id) return invalidRequest(id.message)

  if (action === 'update') {
    const fields = parseUpdateFields(body)
    if ('message' in fields) return invalidRequest(fields.message)
    const result = await updateOwnedEvent(ownerId, id.value, fields.value, appOrigin)
    return result.outcome === 'updated'
      ? jsonResponse({ data: { event: result.event } })
      : mutationError(result.outcome)
  }

  if (action === 'start' || action === 'end') {
    const result = await transitionOwnedEvent(
      ownerId,
      id.value,
      action === 'start' ? 'draft' : 'live',
      action === 'start' ? 'live' : 'ended',
      appOrigin,
    )
    return result.outcome === 'updated'
      ? jsonResponse({ data: { event: result.event } })
      : mutationError(result.outcome)
  }

  return invalidRequest('Action must be create, update, start, or end.')
}

export function createEventsHandler(): VercelFetchHandler {
  return {
    async fetch(request) {
      const requestId = randomUUID()
      const operation = `${request.method} /api/events`

      if (request.method !== 'GET' && request.method !== 'POST') {
        return methodNotAllowedResponse(['GET', 'POST'])
      }

      try {
        const host = await authenticateHost(request)
        if (!host) return errorResponse(401, 'unauthorized', 'Sign in to continue.')

        const { appOrigin } = getServerEnvironment()
        const originError = checkOrigin(request, appOrigin)
        if (originError) return originError

        return request.method === 'GET'
          ? await handleGet(request, host.id, appOrigin)
          : await handlePost(request, host.id, appOrigin)
      } catch (error) {
        logFailure(requestId, operation, error)
        return errorResponse(500, 'internal_error', 'The event request failed. Try again.')
      }
    },
  }
}
