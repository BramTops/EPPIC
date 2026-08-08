import { randomUUID } from 'node:crypto'

import { authenticateHost } from './authorization.js'
import { ownerHasEvent } from './events.js'
import type { VercelFetchHandler } from './http.js'
import { listFinalizedEventPhotos } from './photos.js'
import { logFailure, validateUuid } from './request.js'
import { errorResponse, jsonResponse, methodNotAllowedResponse } from './responses.js'

export function createPhotosHandler(): VercelFetchHandler {
  return {
    async fetch(request) {
      const requestId = randomUUID()
      const operation = `${request.method} /api/photos`

      if (request.method !== 'GET') return methodNotAllowedResponse(['GET'])

      try {
        const host = await authenticateHost(request)
        if (!host) return errorResponse(401, 'unauthorized', 'Sign in to continue.')

        const eventId = validateUuid(new URL(request.url).searchParams.get('event_id'), 'event id')
        if ('message' in eventId) {
          return errorResponse(400, 'invalid_request', eventId.message)
        }

        if (!(await ownerHasEvent(host.id, eventId.value))) {
          return errorResponse(404, 'not_found', 'Event not found.')
        }

        const photos = await listFinalizedEventPhotos(eventId.value)
        return jsonResponse({ data: { photos } })
      } catch (error) {
        logFailure(requestId, operation, error)
        return errorResponse(500, 'internal_error', 'The photo list failed. Try again.')
      }
    },
  }
}
