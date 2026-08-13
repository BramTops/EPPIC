import { randomUUID } from 'node:crypto'

import { getServerEnvironment } from './env.js'
import { findEventByShowToken } from './events.js'
import type { VercelFetchHandler } from './http.js'
import { listAcceptedPhotoPaths } from './photos.js'
import {
  checkOrigin,
  logFailure,
  readJsonBody,
  validateCapabilityToken,
} from './request.js'
import { errorResponse, jsonResponse, methodNotAllowedResponse } from './responses.js'
import { createSignedPhotoRead } from './storage.js'

const REFRESH_READ_URL_WITHIN_MS = 60_000

function cachedReads(value: unknown): ReadonlyMap<string, number> | null {
  if (value === undefined) return new Map()
  if (!Array.isArray(value)) return null

  const cache = new Map<string, number>()
  for (const entry of value) {
    if (
      typeof entry !== 'object' ||
      entry === null ||
      !('id' in entry) ||
      !('expiresAt' in entry) ||
      typeof entry.id !== 'string' ||
      typeof entry.expiresAt !== 'string'
    ) {
      return null
    }
    const expiry = Date.parse(entry.expiresAt)
    if (!Number.isFinite(expiry)) return null
    cache.set(entry.id, expiry)
  }
  return cache
}

export function createShowHandler(): VercelFetchHandler {
  return {
    async fetch(request) {
      const requestId = randomUUID()
      const operation = `${request.method} /api/show`

      if (request.method !== 'POST') return methodNotAllowedResponse(['POST'])

      try {
        const parsedBody = await readJsonBody(request)
        if ('message' in parsedBody) {
          return errorResponse(400, 'invalid_request', parsedBody.message)
        }
        if (parsedBody.value.action !== 'snapshot') {
          return errorResponse(400, 'invalid_request', 'Action must be snapshot.')
        }
        const token = validateCapabilityToken(parsedBody.value.token)
        if ('message' in token) return errorResponse(400, 'invalid_request', token.message)
        const cache = cachedReads(parsedBody.value.cachedReads)
        if (!cache) {
          return errorResponse(400, 'invalid_request', 'Cached read URLs must be valid.')
        }

        const { appOrigin } = getServerEnvironment()
        if (!checkOrigin(request, appOrigin)) {
          return errorResponse(403, 'unauthorized', 'Request origin is not allowed.')
        }

        const event = await findEventByShowToken(token.value)
        if (!event) return errorResponse(404, 'not_found', 'This event link is not valid.')

        if (event.status !== 'live') {
          return jsonResponse({
            data: { event: { publicTitle: event.publicTitle, status: event.status }, photos: [] },
          })
        }

        const now = Date.now()
        const photos = await Promise.all(
          (await listAcceptedPhotoPaths(event.id)).map(async (photo) => {
            const cachedExpiry = cache.get(photo.id)
            if (cachedExpiry && cachedExpiry - now > REFRESH_READ_URL_WITHIN_MS) {
              return { id: photo.id }
            }
            const read = await createSignedPhotoRead(photo.objectPath)
            return { id: photo.id, readUrl: read.url, readUrlExpiresAt: read.expiresAt }
          }),
        )

        return jsonResponse({
          data: { event: { publicTitle: event.publicTitle, status: event.status }, photos },
        })
      } catch (error) {
        logFailure(requestId, operation, error)
        return errorResponse(500, 'internal_error', 'The slideshow could not be updated. Try again.')
      }
    },
  }
}
