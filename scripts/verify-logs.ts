import { formatFailureLog } from '../server/request.js'

const requestId = '00000000-0000-4000-8000-000000000000'
const sensitiveValues = [
  'guest@example.com',
  'join-token-value',
  'show-token-value',
  'https://storage.example/signed-read-url',
  'events/event-id/photo-id.webp',
  '{"photoBytes":"private"}',
]

function parseLog(value: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(value)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Failure log is not a JSON object')
  }
  return parsed as Record<string, unknown>
}

const safeLog = formatFailureLog(requestId, 'POST /api/uploads', {
  code: 'storage_operation_failed',
  email: sensitiveValues[0],
  message: sensitiveValues[1],
  requestBody: sensitiveValues[5],
  signedUrl: sensitiveValues[3],
})
const parsedSafeLog = parseLog(safeLog)

if (
  parsedSafeLog.category !== 'storage_operation_failed' ||
  parsedSafeLog.operation !== 'POST /api/uploads' ||
  parsedSafeLog.outcome !== 'error' ||
  parsedSafeLog.requestId !== requestId
) {
  throw new Error('Failure log does not contain the expected safe fields')
}

for (const sensitiveValue of sensitiveValues) {
  if (safeLog.includes(sensitiveValue)) {
    throw new Error(`Sensitive value leaked into failure log: ${sensitiveValue}`)
  }
}

const unsafeLog = parseLog(
  formatFailureLog('not-a-request-id', 'POST /api/uploads?token=secret', {
    code: 'invalid category with spaces',
  }),
)

if (unsafeLog.category !== 'unexpected' || unsafeLog.operation !== 'unknown' || unsafeLog.requestId !== 'unknown') {
  throw new Error('Unsafe log fields were not reduced to safe sentinel values')
}

console.log('Structured failure logging excludes sensitive error data and unsafe labels.')
