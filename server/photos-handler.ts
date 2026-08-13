import { randomUUID } from 'node:crypto'

import { authenticateHost } from './authorization.js'
import { getServerEnvironment } from './env.js'
import { ownerHasEvent } from './events.js'
import type { VercelFetchHandler } from './http.js'
import { listModerationPhotos, moderatePhoto } from './photos.js'
import {
  checkOrigin,
  logFailure,
  readJsonBody,
  validateUuid,
} from './request.js'
import { errorResponse, jsonResponse, methodNotAllowedResponse } from './responses.js'
import { deletePhotoObject } from './storage.js'

export function createPhotosHandler(): VercelFetchHandler {
  return {
    async fetch(request) {
      const requestId = randomUUID()
      const operation = `${request.method} /api/photos`

      if (request.method !== 'GET' && request.method !== 'POST') {
        return methodNotAllowedResponse(['GET', 'POST'])
      }

      try {
        const host = await authenticateHost(request)
        if (!host) return errorResponse(401, 'unauthorized', 'Sign in to continue.')

        const { appOrigin } = getServerEnvironment()
        if (!checkOrigin(request, appOrigin)) {
          return errorResponse(403, 'unauthorized', 'Request origin is not allowed.')
        }

        if (request.method === 'GET') {
          const eventId = validateUuid(new URL(request.url).searchParams.get('event_id'), 'event id')
          if ('message' in eventId) {
            return errorResponse(400, 'invalid_request', eventId.message)
          }

          if (!(await ownerHasEvent(host.id, eventId.value))) {
            return errorResponse(404, 'not_found', 'Event not found.')
          }

          const photos = await listModerationPhotos(eventId.value)
          return jsonResponse({ data: { photos } })
        }

        const parsedBody = await readJsonBody(request)
        if ('message' in parsedBody) {
          return errorResponse(400, 'invalid_request', parsedBody.message)
        }

        const action = parsedBody.value.action
        if (action !== 'accept' && action !== 'reject' && action !== 'delete') {
          return errorResponse(400, 'invalid_request', 'Action must be accept, reject, or delete.')
        }
        const eventId = validateUuid(parsedBody.value.eventId, 'event id')
        const photoId = validateUuid(parsedBody.value.photoId, 'photo id')
        if ('message' in eventId || 'message' in photoId) {
          return errorResponse(
            400,
            'invalid_request',
            'A valid event id and photo id are required.',
          )
        }
        if (!(await ownerHasEvent(host.id, eventId.value))) {
          return errorResponse(404, 'not_found', 'Event not found.')
        }

        const result = await moderatePhoto(eventId.value, photoId.value, action)
        if (result.outcome === 'not_found') {
          return errorResponse(404, 'not_found', 'Photo not found.')
        } else if (result.outcome === 'conflict') {
          return errorResponse(409, 'conflict', 'Photo state changed. Refresh and try again.')
        }
        if (result.objectPath) {
          try {
            await deletePhotoObject(result.objectPath)
          } catch (error) {
            logFailure(requestId, `${operation} storage deletion`, error)
          }
        }
        return jsonResponse({ data: { photo: result.photo } })
      } catch (error) {
        logFailure(requestId, operation, error)
        return errorResponse(500, 'internal_error', 'The photo list failed. Try again.')
      }
    },
  }
}
