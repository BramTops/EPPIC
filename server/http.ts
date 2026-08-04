import {
  foundationResponse,
  methodNotAllowedResponse,
  type FoundationEndpoint,
} from './responses.ts'

export type VercelFetchHandler = Readonly<{
  fetch(request: Request): Response | Promise<Response>
}>

export function createFoundationHandler(endpoint: FoundationEndpoint): VercelFetchHandler {
  return {
    fetch(request) {
      if (request.method === 'GET') {
        return foundationResponse(endpoint)
      }

      if (request.method === 'HEAD') {
        const response = foundationResponse(endpoint)
        return new Response(null, response)
      }

      return methodNotAllowedResponse(['GET', 'HEAD'])
    },
  }
}
