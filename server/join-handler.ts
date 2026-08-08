import { randomUUID } from 'node:crypto'

import { getServerEnvironment } from './env.js'
import { findEventByJoinToken } from './events.js'
import type { VercelFetchHandler } from './http.js'
import {
  checkOrigin,
  logFailure,
  readJsonBody,
  validateCapabilityToken,
} from './request.js'
import { errorResponse, jsonResponse, methodNotAllowedResponse } from './responses.js'

export function createJoinHandler(): VercelFetchHandler {
  return {
    async fetch(request) {
      const requestId = randomUUID()
      const operation = `${request.method} /api/join`

      if (request.method !== 'POST') return methodNotAllowedResponse(['POST'])

      try {
        const parsedBody = await readJsonBody(request)
        if ('message' in parsedBody) {
          return errorResponse(400, 'invalid_request', parsedBody.message)
        }

        if (parsedBody.value.action !== 'resolve') {
          return errorResponse(400, 'invalid_request', 'Action must be resolve.')
        }

        const token = validateCapabilityToken(parsedBody.value.token)
        if ('message' in token) return errorResponse(400, 'invalid_request', token.message)

        const { appOrigin } = getServerEnvironment()
        if (!checkOrigin(request, appOrigin)) {
          return errorResponse(403, 'unauthorized', 'Request origin is not allowed.')
        }

        const event = await findEventByJoinToken(token.value)
        if (!event) return errorResponse(404, 'not_found', 'This event link is not valid.')

        return jsonResponse({
          data: {
            event: {
              moderationMode: event.moderationMode,
              publicTitle: event.publicTitle,
              status: event.status,
            },
          },
        })
      } catch (error) {
        logFailure(requestId, operation, error)
        return errorResponse(500, 'internal_error', 'The event could not be opened. Try again.')
      }
    },
  }
}
