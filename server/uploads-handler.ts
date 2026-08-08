import { randomUUID } from 'node:crypto'

import { getServerEnvironment } from './env.js'
import { findEventByJoinToken } from './events.js'
import type { VercelFetchHandler } from './http.js'
import { finalizePhoto, reservePhoto, type FinalizeFields } from './photos.js'
import {
  checkOrigin,
  logFailure,
  readJsonBody,
  validateCapabilityToken,
  validateUuid,
} from './request.js'
import { errorResponse, jsonResponse, methodNotAllowedResponse } from './responses.js'
import {
  createSignedPhotoUpload,
  MAX_PHOTO_BYTES,
  StorageOperationError,
} from './storage.js'

function validatePositiveInteger(
  value: unknown,
  maximum: number,
): number | null {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= maximum
    ? (value as number)
    : null
}

function parseFinalizeFields(body: Record<string, unknown>): FinalizeFields | null {
  const width = validatePositiveInteger(body.width, 2560)
  const height = validatePositiveInteger(body.height, 2560)
  const byteSize = validatePositiveInteger(body.byteSize, MAX_PHOTO_BYTES)

  return width && height && byteSize ? { byteSize, height, width } : null
}

export function createUploadsHandler(): VercelFetchHandler {
  return {
    async fetch(request) {
      const requestId = randomUUID()
      const operation = `${request.method} /api/uploads`

      if (request.method !== 'POST') return methodNotAllowedResponse(['POST'])

      try {
        const parsedBody = await readJsonBody(request)
        if ('message' in parsedBody) {
          return errorResponse(400, 'invalid_request', parsedBody.message)
        }

        const { value: body } = parsedBody
        if (body.action !== 'reserve' && body.action !== 'finalize') {
          return errorResponse(400, 'invalid_request', 'Action must be reserve or finalize.')
        }

        const token = validateCapabilityToken(body.token)
        if ('message' in token) return errorResponse(400, 'invalid_request', token.message)

        const { appOrigin } = getServerEnvironment()
        if (!checkOrigin(request, appOrigin)) {
          return errorResponse(403, 'unauthorized', 'Request origin is not allowed.')
        }

        const event = await findEventByJoinToken(token.value)
        if (!event) return errorResponse(404, 'not_found', 'This event link is not valid.')

        if (body.action === 'reserve') {
          if (event.status !== 'live') {
            return errorResponse(409, 'event_not_live', 'This event is not accepting photos.')
          }

          const reservation = await reservePhoto(event.id)
          const upload = await createSignedPhotoUpload(reservation.objectPath)
          return jsonResponse(
            {
              data: {
                reservation: {
                  path: upload.path,
                  photoId: reservation.id,
                  uploadToken: upload.token,
                },
              },
            },
            { status: 201 },
          )
        }

        const photoId = validateUuid(body.photoId, 'photo id')
        const fields = parseFinalizeFields(body)
        if ('message' in photoId || !fields) {
          return errorResponse(
            400,
            'invalid_photo',
            'Valid photo dimensions and byte size are required.',
          )
        }

        const result = await finalizePhoto(event, photoId.value, fields)
        if (result.outcome === 'finalized') {
          return jsonResponse({ data: { photo: result.photo } })
        }
        if (result.outcome === 'not_found') {
          return errorResponse(404, 'not_found', 'Photo reservation not found.')
        }
        if (result.outcome === 'event_not_live') {
          return errorResponse(409, 'event_not_live', 'This event is not accepting photos.')
        }
        if (result.outcome === 'invalid_photo') {
          return errorResponse(400, 'invalid_photo', 'The uploaded photo is not a valid WebP.')
        }
        return errorResponse(409, 'conflict', 'Photo state changed. Choose the photo again.')
      } catch (error) {
        logFailure(requestId, operation, error)
        return error instanceof StorageOperationError
          ? errorResponse(502, 'upload_failed', 'The photo upload failed. Try again.')
          : errorResponse(500, 'internal_error', 'The photo upload failed. Try again.')
      }
    },
  }
}
